import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { onRequest } from '../functions/api/[[path]].js';

const root=new URL('../',import.meta.url);
mkdirSync(new URL('.data/',root),{recursive:true});
const raw=new DatabaseSync(fileURLToPath(new URL('.data/fieldnote.sqlite',root)));
raw.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)');
for(const name of ['0001_initial.sql','0002_inventory.sql','0003_tickets.sql','0004_ticket_categories.sql']){
  if(raw.prepare('SELECT name FROM local_migrations WHERE name=?').get(name))continue;
  raw.exec('BEGIN');
  try{raw.exec(readFileSync(new URL('migrations/'+name,root),'utf8'));
    raw.prepare('INSERT INTO local_migrations VALUES(?)').run(name);raw.exec('COMMIT');
  }catch(e){raw.exec('ROLLBACK');throw e}
}
if(process.argv.includes('--demo')){
  raw.exec(readFileSync(new URL('seeds/demo.sql',root),'utf8'));
  raw.exec(readFileSync(new URL('seeds/tickets-demo.sql',root),'utf8'));
}
class Statement{
  constructor(sql,args=[]){this.sql=sql;this.args=args}
  bind(...args){return new Statement(this.sql,args.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v))}
  async first(){return raw.prepare(this.sql).get(...this.args)??null}
  async all(){return {results:raw.prepare(this.sql).all(...this.args)}}
  async run(){return {meta:raw.prepare(this.sql).run(...this.args)}}
}
const DB={prepare:s=>new Statement(s),async batch(ss){raw.exec('BEGIN');try{
  const results=[];for(const s of ss)results.push(await s.run());raw.exec('COMMIT');return results;
}catch(e){raw.exec('ROLLBACK');throw e}}};
const staticFiles={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/tickets.js':'tickets.js','/styles.css':'styles.css'};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname.startsWith('/api/')){
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const request=new Request(url,{method:req.method,headers:req.headers,
        ...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});
      const result=await onRequest({request,env:{DB},params:{path:url.pathname.slice(5).split('/').filter(Boolean)}});
      res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));return;
    }
    const name=staticFiles[url.pathname];
    if(!name){res.writeHead(404);res.end('Not found');return}
    const type=name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html';
    res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(readFileSync(new URL('public/'+name,root)));
  }catch(e){console.error(e);res.writeHead(500);res.end('Local request failed')}
});
const port=Number(process.env.PORT||8788);
server.listen(port,'127.0.0.1',()=>console.log('Local tracker: http://127.0.0.1:'+port));
