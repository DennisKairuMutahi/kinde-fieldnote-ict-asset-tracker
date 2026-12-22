-- Keep the original category for existing repair workflows and older clients.
ALTER TABLE tickets ADD COLUMN support_category TEXT CHECK(support_category IN (
  'Hardware and computer maintenance','Printers and printing','Network and internet',
  'Email and Microsoft 365','User accounts and access management','Software and applications',
  'Data backup and recovery','VoIP and communication','IT support and training','Cybersecurity and antivirus',
  'Onboarding and offboarding','IT procurement and asset management','Audio/visual (AV) and conferencing',
  'CCTV and physical security','Mobile device management (MDM)','Server and infrastructure',
  'Website and domain management','ERP and business systems','General inquiry and other'
));
UPDATE tickets SET support_category=CASE category
  WHEN 'Hardware Repair' THEN 'Hardware and computer maintenance'
  WHEN 'Preventive Maintenance' THEN 'Hardware and computer maintenance'
  WHEN 'Network / Connectivity' THEN 'Network and internet'
  WHEN 'Software / License' THEN 'Software and applications'
  WHEN 'Onboarding / Offboarding' THEN 'Onboarding and offboarding'
  ELSE 'General inquiry and other' END
WHERE support_category IS NULL;
CREATE INDEX ticket_support_category ON tickets(support_category);
