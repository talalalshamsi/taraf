import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, doc, getDocFromServer, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
const app=initializeApp({apiKey:"AIzaSyAzktjg5H1VHOQIOcLIXSc65LdgtedlWl4",authDomain:"incira-f36a9.firebaseapp.com",projectId:"incira-f36a9",storageBucket:"incira-f36a9.firebasestorage.app",messagingSenderId:"559229260804",appId:"1:559229260804:web:c72540461b0328203dd151"});
const auth=getAuth(app), db=getFirestore(app);
const owner="3GO8mEFpHwQl420MsVJe8QBL83h1";
function ref(){if(auth.currentUser?.uid!==owner)throw Error("Unauthorized");return doc(db,"owners",owner,"snapshots","current")}
export const login=(email,password)=>signInWithEmailAndPassword(auth,email,password);
export const logout=()=>signOut(auth);
export const observe=callback=>onAuthStateChanged(auth,callback);
export async function readSnapshot(){const s=await getDocFromServer(ref());if(!s.exists())return {revision:0,data:null};const v=s.data();if(!Number.isSafeInteger(v.revision)||v.revision<1||typeof v.payload!=="string")throw Error("Invalid snapshot");return {revision:v.revision,data:JSON.parse(v.payload)}}
export async function writeSnapshot(data,expectedRevision){
 if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid revision");
 const payload=JSON.stringify(data);
 if(new TextEncoder().encode(payload).length>850000)throw Error("Snapshot exceeds safe size");
 const target=ref();
 return runTransaction(db,async tx=>{
 const s=await tx.get(target), revision=s.exists()?s.data().revision:0;
 if(revision!==expectedRevision)throw Error("Conflict: remote data changed");
 tx.set(target,{payload,revision:revision+1,updatedAt:serverTimestamp()});
 return revision+1;
 });
}
