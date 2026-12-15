const {Pool}=require('pg');
let pool;
function db(){if(!(process.env.EDUTEND_DATABASE_URL||process.env.DATABASE_URL))throw Object.assign(Error('Database setup required'),{status:503});return pool ||=new Pool({connectionString:process.env.EDUTEND_DATABASE_URL||process.env.DATABASE_URL,max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:8000});}
async function tx(fn){const c=await db().connect();try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
module.exports={db,tx};
