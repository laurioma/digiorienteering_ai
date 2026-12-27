import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Supabase loads safeupdate for requests from the site. A local database accepts these.
test('every update and delete in the database functions has a where clause',()=>{
  for(const file of ['courses.sql','courses-owner.sql']){
    const sql=readFileSync(new URL('../deploy/'+file,import.meta.url),'utf8').replace(/--.*$/gm,'');
    const statements=sql.match(/^\s*(update|delete from)\s[^;]*;/gim)||[];
    if(file==='courses-owner.sql')assert.ok(statements.length>=6,String(statements.length));
    for(const s of statements)assert.match(s,/\swhere\s/i,s);
  }
});
