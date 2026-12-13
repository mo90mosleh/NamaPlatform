import {accountHandler} from '../../supabase/functions/nama-commercial-accounts/index.ts';

Deno.serve({hostname:'127.0.0.1',port:Number(Deno.env.get('NAMA_TEST_EDGE_PORT')),onListen:()=>console.log('Edge fixture ready')},accountHandler);
