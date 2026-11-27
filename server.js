const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'boletines.db');
const DOC_ROOT = process.env.DOC_ROOT || '';
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'usuario');
CREATE TABLE IF NOT EXISTS companies (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS clients (id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES companies(id), name TEXT NOT NULL, UNIQUE(company_id,name));
CREATE TABLE IF NOT EXISTS bulletins (id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), number TEXT, title TEXT NOT NULL, address TEXT, installation_type TEXT, status TEXT NOT NULL DEFAULT 'Para preparar', notes TEXT DEFAULT '', folder_path TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, bulletin_id INTEGER NOT NULL REFERENCES bulletins(id), user TEXT NOT NULL, action TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
`);
if (!db.prepare('SELECT id FROM users LIMIT 1').get()) {
  db.prepare('INSERT INTO users(username,password_hash,role) VALUES(?,?,?)').run('admin', bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'Cambiar123!', 10), 'admin');
}
const STATUSES = ['Para preparar','Revisar','Para tramitar','En trámite','Facturación'];
app.use(express.json());
app.use(session({ secret: process.env.SESSION_SECRET || 'cambia-esta-clave-de-sesion', resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 8*60*60*1000 } }));
app.use(express.static(path.join(__dirname, 'public')));
const auth = (req,res,next) => req.session.user ? next() : res.status(401).json({error:'Inicia sesión'});
const admin = (req,res,next) => req.session.user?.role === 'admin' ? next() : res.status(403).json({error:'Se requiere administrador'});
app.post('/api/login',(req,res)=>{const {username,password}=req.body||{};const u=db.prepare('SELECT * FROM users WHERE username=?').get(username);if(!u||!bcrypt.compareSync(password||'',u.password_hash))return res.status(401).json({error:'Usuario o contraseña incorrectos'});req.session.user={id:u.id,username:u.username,role:u.role};res.json({user:req.session.user});});
app.post('/api/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/me',(req,res)=>res.json({user:req.session.user||null}));
app.get('/api/statuses',(req,res)=>res.json(STATUSES));
app.get('/api/companies',auth,(req,res)=>res.json(db.prepare('SELECT c.*,COUNT(DISTINCT cl.id) clients_count,COUNT(DISTINCT b.id) bulletins_count FROM companies c LEFT JOIN clients cl ON cl.company_id=c.id LEFT JOIN bulletins b ON b.client_id=cl.id GROUP BY c.id ORDER BY c.name').all()));
app.post('/api/companies',auth,(req,res)=>{const name=(req.body.name||'').trim();if(!name)return res.status(400).json({error:'Indica el nombre de la empresa'});try{const info=db.prepare('INSERT INTO companies(name) VALUES(?)').run(name);res.json({id:info.lastInsertRowid,name});}catch(e){res.status(400).json({error:'La empresa ya existe'});}});
app.get('/api/clients',auth,(req,res)=>res.json(db.prepare('SELECT cl.*,c.name company_name,COUNT(b.id) bulletins_count FROM clients cl JOIN companies c ON c.id=cl.company_id LEFT JOIN bulletins b ON b.client_id=cl.id GROUP BY cl.id ORDER BY c.name,cl.name').all()));
app.post('/api/clients',auth,(req,res)=>{const company_id=Number(req.body.company_id),name=(req.body.name||'').trim();if(!company_id||!name)return res.status(400).json({error:'Empresa y cliente son obligatorios'});try{const info=db.prepare('INSERT INTO clients(company_id,name) VALUES(?,?)').run(company_id,name);res.json({id:info.lastInsertRowid});}catch(e){res.status(400).json({error:'Ese cliente ya existe en la empresa indicada'});}});
app.get('/api/bulletins',auth,(req,res)=>{const q='%'+(req.query.q||'').trim()+'%';const status=req.query.status||'';res.json(db.prepare(`SELECT b.*,cl.name client_name,c.name company_name FROM bulletins b JOIN clients cl ON cl.id=b.client_id JOIN companies c ON c.id=cl.company_id WHERE (b.number LIKE ? OR b.title LIKE ? OR cl.name LIKE ? OR c.name LIKE ?) AND (?='' OR b.status=?) ORDER BY b.updated_at DESC`).all(q,q,q,q,status,status));});
app.post('/api/bulletins',auth,(req,res)=>{const x=req.body||{};if(!x.client_id||!(x.title||'').trim())return res.status(400).json({error:'Cliente y título del boletín son obligatorios'});if(x.status&&!STATUSES.includes(x.status))return res.status(400).json({error:'Estado no válido'});const info=db.prepare('INSERT INTO bulletins(client_id,number,title,address,installation_type,status,notes,folder_path) VALUES(?,?,?,?,?,?,?,?)').run(x.client_id,x.number||'',x.title.trim(),x.address||'',x.installation_type||'',x.status||STATUSES[0],x.notes||'',x.folder_path||'');db.prepare('INSERT INTO history(bulletin_id,user,action) VALUES(?,?,?)').run(info.lastInsertRowid,req.session.user.username,'Boletín creado');res.json({id:info.lastInsertRowid});});
app.put('/api/bulletins/:id',auth,(req,res)=>{const id=Number(req.params.id),x=req.body||{};const old=db.prepare('SELECT * FROM bulletins WHERE id=?').get(id);if(!old)return res.status(404).json({error:'Boletín no encontrado'});if(x.status&&!STATUSES.includes(x.status))return res.status(400).json({error:'Estado no válido'});const fields=['client_id','number','title','address','installation_type','status','notes','folder_path'];const vals=fields.map(k=>x[k]===undefined?old[k]:x[k]);db.prepare('UPDATE bulletins SET client_id=?,number=?,title=?,address=?,installation_type=?,status=?,notes=?,folder_path=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(...vals,id);if(old.status!==vals[5])db.prepare('INSERT INTO history(bulletin_id,user,action) VALUES(?,?,?)').run(id,req.session.user.username,`Estado cambiado: ${old.status} → ${vals[5]}`);else db.prepare('INSERT INTO history(bulletin_id,user,action) VALUES(?,?,?)').run(id,req.session.user.username,'Ficha modificada');res.json({ok:true});});
app.get('/api/bulletins/:id/history',auth,(req,res)=>res.json(db.prepare('SELECT * FROM history WHERE bulletin_id=? ORDER BY created_at DESC').all(req.params.id)));
app.get('/api/folder/:id',auth,(req,res)=>{const b=db.prepare('SELECT folder_path FROM bulletins WHERE id=?').get(req.params.id);if(!b)return res.status(404).json({error:'Boletín no encontrado'});if(!DOC_ROOT)return res.status(400).json({error:'Configura DOC_ROOT en el servidor para habilitar el acceso a carpetas'});const target=path.resolve(DOC_ROOT,b.folder_path||'');if(!target.startsWith(path.resolve(DOC_ROOT)+path.sep)&&target!==path.resolve(DOC_ROOT))return res.status(403).json({error:'Ruta fuera de la carpeta documental autorizada'});if(!fs.existsSync(target))return res.status(404).json({error:'No se encuentra la carpeta configurada'});res.json({path:target,files:fs.readdirSync(target,{withFileTypes:true}).map(d=>({name:d.name,directory:d.isDirectory()}))});});
app.post('/api/users',auth,admin,(req,res)=>{const {username,password,role='usuario'}=req.body||{};if(!username||!password||password.length<10)return res.status(400).json({error:'Usuario y contraseña de al menos 10 caracteres obligatorios'});try{db.prepare('INSERT INTO users(username,password_hash,role) VALUES(?,?,?)').run(username,bcrypt.hashSync(password,10),role==='admin'?'admin':'usuario');res.json({ok:true});}catch(e){res.status(400).json({error:'El usuario ya existe'});}});
app.listen(PORT,()=>console.log(`Boletines Pro disponible en http://localhost:${PORT}`));
