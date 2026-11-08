import {apiFetch,jsonBody} from './api';
/** No persistence, external storage or public URL; the authorized response stays in memory for download. */
export async function downloadPrivateDocument(path:string){
 const response=await apiFetch(path,{method:'POST',...jsonBody({}),cache:'no-store'});
 if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Formato de documento indisponível.');
 const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='kalend-formulario-privado.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
