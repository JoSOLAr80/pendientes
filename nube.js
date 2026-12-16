// Sincronización en vivo con Firebase (Firestore + inicio de sesión con correo).
// La configuración del proyecto está en config.js (la usa también ver.html, el link de solo lectura).
import { CONFIG } from "./config.js";

const V = "13.5.1";
const avisar = (tipo, detail) => document.dispatchEvent(new CustomEvent("nube:" + tipo, { detail }));

if (!CONFIG) {
  window.Nube = { configurada: false };
  avisar("estado", { configurada: false });
} else {
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const A = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
  const F = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);

  const app = initializeApp(CONFIG);
  const auth = A.getAuth(app);
  const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  let user = null, quitar = null, quitarAj = null;

  const col = () => F.collection(db, "usuarios", user.uid, "pendientes");
  const limpio = it => JSON.parse(JSON.stringify(it)); // quita undefined

  window.Nube = {
    configurada: true,
    get usuario() { return user && { uid: user.uid, correo: user.email } },
    entrar: (c, p) => A.signInWithEmailAndPassword(auth, c, p),
    crear: (c, p) => A.createUserWithEmailAndPassword(auth, c, p),
    recuperar: c => A.sendPasswordResetEmail(auth, c),
    salir: () => A.signOut(auth),
    guardar: it => F.setDoc(F.doc(col(), it.id), limpio(it)),
    borrar: id => F.deleteDoc(F.doc(col(), id)),
    async guardarVarios(lista) {
      for (let i = 0; i < lista.length; i += 400) {
        const b = F.writeBatch(db);
        lista.slice(i, i + 400).forEach(it => b.set(F.doc(col(), it.id), limpio(it)));
        await b.commit();
      }
    },
    async borrarVarios(ids) {
      for (let i = 0; i < ids.length; i += 400) {
        const b = F.writeBatch(db);
        ids.slice(i, i + 400).forEach(id => b.delete(F.doc(col(), id)));
        await b.commit();
      }
    },
    guardarAjustes: datos => F.setDoc(F.doc(db, "usuarios", user.uid), datos, { merge: true }),
    // Link de solo lectura: compartidos/{token} lo puede leer cualquiera que tenga el link (sin cuenta).
    publicarCompartido: (token, lista) => F.setDoc(F.doc(db, "compartidos", token), { uid: user.uid, actualizado: Date.now(), items: limpio(lista) }),
    borrarCompartido: token => F.deleteDoc(F.doc(db, "compartidos", token)),
  };

  A.onAuthStateChanged(auth, u => {
    quitar?.(); quitarAj?.(); quitar = quitarAj = null;
    user = u;
    avisar("estado", { configurada: true, usuario: window.Nube.usuario });
    if (!u) return;
    quitar = F.onSnapshot(col(), { includeMetadataChanges: true }, s => {
      avisar("datos", {
        items: s.docs.map(d => d.data()),
        desdeServidor: !s.metadata.fromCache,
        pendienteDeSubir: s.metadata.hasPendingWrites,
      });
    }, e => avisar("error", { mensaje: e.message }));
    quitarAj = F.onSnapshot(F.doc(db, "usuarios", u.uid), d => avisar("ajustes", d.data() || {}));
  });
}
