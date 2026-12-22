import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {fileURLToPath} from 'node:url';
import {resolve,extname,sep} from 'node:path';

const dist=fileURLToPath(new URL('./dist',import.meta.url));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2'};
try{
  const file=parseEnv(await readFile(new URL('../../.env',import.meta.url),'utf8'));
  for(const [name,value] of Object.entries(file))if(process.env[name]===undefined)process.env[name]=value;
}catch(error){if(error.code!=='ENOENT')throw error;}
const {handleApi}=await import('./backend.js');
createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname.startsWith('/api/'))return handleApi(req,res,url);
  try{const file=resolve(dist,url.pathname==='/'?'index.html':`.${url.pathname}`);if(!file.startsWith(dist+sep)||!mime[extname(file)])throw new Error('Not found');const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)],'X-Content-Type-Options':'nosniff'});res.end(data);}catch{res.writeHead(404);res.end('Run npm run build first.');}
}).listen(5175,'127.0.0.1',()=>console.log('ChronoSync: http://127.0.0.1:5175'));
