// The legacy category remains available for repair workflows and older imports.
export const supportCategories=[
  'Hardware and computer maintenance','Printers and printing','Network and internet',
  'Email and Microsoft 365','User accounts and access management','Software and applications',
  'Data backup and recovery','VoIP and communication','IT support and training',
  'Cybersecurity and antivirus','Onboarding and offboarding','IT procurement and asset management',
  'Audio/visual (AV) and conferencing','CCTV and physical security','Mobile device management (MDM)',
  'Server and infrastructure','Website and domain management','ERP and business systems','General inquiry and other'
];
const legacy=[
  'Hardware Repair','Hardware Repair','Network / Connectivity','Software / License','General Support',
  'Software / License','General Support','Network / Connectivity','General Support','General Support',
  'Onboarding / Offboarding','General Support','Hardware Repair','General Support','General Support',
  'General Support','General Support','Software / License','Others'
];
export const legacyCategories=['Hardware Repair','Preventive Maintenance','Software / License','Network / Connectivity',
  'Onboarding / Offboarding','General Support','Others'];
const previousToNew=['Hardware and computer maintenance','Hardware and computer maintenance','Software and applications',
  'Network and internet','Onboarding and offboarding','General inquiry and other','General inquiry and other'];
export function normalizeCategory(value){
  if(supportCategories.includes(value))return value;
  const i=legacyCategories.indexOf(value);return i<0?'':previousToNew[i];
}
export function legacyCategory(value,previous=''){
  if(legacyCategories.includes(previous)&&normalizeCategory(previous)===value)return previous;
  return legacy[supportCategories.indexOf(value)]||'';
}
