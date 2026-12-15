const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const random=()=>crypto.randomBytes(32).toString('hex');
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
function equal(a,b){if(typeof a!=='string'||typeof b!=='string')return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&crypto.timingSafeEqual(x,y)}
function passwordValid(p){return typeof p==='string'&&p.length>=12&&p.length<=128}
async function hashPassword(p){if(!passwordValid(p))throw Error('Password must contain 12–128 characters');const salt=random();return salt+':'+(await scrypt(p,salt,64)).toString('hex')}
async function checkPassword(p,stored){if(typeof p!=='string'||p.length>128)return false;const [salt,hash]=(stored||'0'.repeat(64)+':'+ '0'.repeat(128)).split(':');return equal((await scrypt(p,salt,64)).toString('hex'),hash)}
function qrToken(id,secret,now=Date.now()){const slot=Math.floor(now/30000);return id+'.'+slot+'.'+crypto.createHmac('sha256',secret).update(id+'.'+slot).digest('hex')}
function verifyQR(token,id,secret,now=Date.now()){return typeof token==='string'&&[now,now-30000].some(t=>equal(token,qrToken(id,secret,t)))}
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
module.exports={random,digest,equal,passwordValid,hashPassword,checkPassword,qrToken,verifyQR,uuid};
