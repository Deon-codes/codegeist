import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep} from 'node:path';

try{
  const file=parseEnv(await readFile(new URL('../../.env',import.meta.url),'utf8'));
  for(const [name,value] of Object.entries(file))if(process.env[name]===undefined)process.env[name]=value;
}catch(error){if(error.code!=='ENOENT')throw error;}
const demo=process.env.CHRONOSYNC_DEMO_MODE==='true';
// Sample projects never share a folder with real ones.
if(demo&&!process.env.CHRONOSYNC_DATA_DIR)process.env.CHRONOSYNC_DATA_DIR=fileURLToPath(new URL('./.data/demo',import.meta.url));

// The unified workspace, once it is built. In development Vite serves it on port 5176.
const dist=fileURLToPath(new URL('../deadline-impact/dist',import.meta.url));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'};
const security={
  'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};
const {handleRequest}=await import('./app-api.js');
if(demo){
  const {seedDemo}=await import('./demo-seed.js');
  const ready=await seedDemo();
  console.log(ready.length?`ChronoSync demo accounts are ready: ${ready.join(', ')}`:'ChronoSync demo mode has no accounts. Run "npm run setup:demo" in the repository root.');
}
createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname.startsWith('/api/'))return handleRequest(req,res,url);
  try{
    const file=resolve(dist,url.pathname==='/'?'index.html':`.${url.pathname}`);
    if(!file.startsWith(dist+sep)||!mime[extname(file)])throw new Error('Not found');
    const data=await readFile(file);
    res.writeHead(200,{'Content-Type':mime[extname(file)],...security});res.end(data);
  }catch{res.writeHead(404,security);res.end(existsSync(dist)?'Not found':'Build the workspace first: npm --prefix modules/deadline-impact run build');}
}).listen(5175,'127.0.0.1',()=>console.log('ChronoSync server: http://127.0.0.1:5175'));
