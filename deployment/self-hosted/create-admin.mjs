const input=await new Response(Deno.stdin.readable).json();
const token=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const response=await fetch(Deno.env.get('SUPABASE_URL')+'/auth/v1/admin/users',{
  method:'POST',
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify({email:input.email,password:input.password,email_confirm:true}),
});
if(!response.ok)throw Error('Auth user creation failed (HTTP '+response.status+').');
const {id}=await response.json();
if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('Auth returned an invalid user ID.');
console.log(id);
