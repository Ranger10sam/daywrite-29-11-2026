// Retired: deployed endpoints must fail closed after removing the old intermediary.
Deno.serve(()=>Response.json({error:'This billing integration has been retired.'},{status:410,headers:{'Cache-Control':'no-store'}}));
