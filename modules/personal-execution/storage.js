import {randomUUID} from 'node:crypto';
import {appendFile,mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export const directory=process.env.CHRONOSYNC_DATA_DIR?resolve(process.env.CHRONOSYNC_DATA_DIR):fileURLToPath(new URL('./.data',import.meta.url));

/** One JSON file. Changes run one after another, and a crash never leaves half a file. */
export function jsonFile(name,empty){
  const path=resolve(directory,name);
  let last=Promise.resolve();
  const read=async()=>{try{return JSON.parse(await readFile(path,'utf8'));}catch(error){if(error.code==='ENOENT')return empty();throw error;}};
  const mutate=change=>{
    const next=last.catch(()=>{}).then(async()=>{
      const data=await read(),result=await change(data);
      await mkdir(directory,{recursive:true,mode:0o700});
      const temporary=`${path}.${randomUUID()}.tmp`;
      await writeFile(temporary,JSON.stringify(data),{mode:0o600});await rename(temporary,path);
      return result;
    });
    last=next;return next;
  };
  return {read,mutate};
}

const auditPath=resolve(directory,'audit.jsonl');
/** Append-only record of management actions. */
export async function audit(entry){
  await mkdir(directory,{recursive:true,mode:0o700});
  await appendFile(auditPath,`${JSON.stringify({id:randomUUID(),at:new Date().toISOString(),...entry})}\n`,{mode:0o600});
}
export async function readAudit(){
  try{return (await readFile(auditPath,'utf8')).split('\n').filter(Boolean).map(line=>JSON.parse(line));}
  catch(error){if(error.code==='ENOENT')return [];throw error;}
}
