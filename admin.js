// Whereapp — panel de administración: motorizados, cuotas, carreras, reseñas, tarifas y números.

import {
  signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut, deleteUser,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit, onSnapshot,
  serverTimestamp, increment, writeBatch, Timestamp, runTransaction,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  auth, authSecundaria, db, NOMBRE, botonTema, botonInstalar, nuevoMapa, ICONOS, recargos, motivoEntrada, SERVICIOS, icono, transicion, activarBarra, correoDe, $, $$, esc, usd, fecha, fechaTexto, estrellas, habilitado,
  leerTarifas, escucharTarifas, aviso, avisoSinConfigurar, bs, sonarAlerta, mostrarLugares, tipoLugar, TIPOS_PARA_AGREGAR, cargarLugares, normalizar, lineaRecta, ASPECTOS, insigniasSeguridad, opinionPublica, fotosDe, olvidarFotos, achicarFoto, pintarFotos,
  hoyLocal,
  enlaceWhatsapp, ANUNCIO_PREDETERMINADO, htmlPublicidad, enlacePublicidad,
  DOCUMENTOS, estadoDoc, resumenDocs, finDocumentos, fechaCorta,
  filasRecorrido, marcarRecorrido, mapsRuta, textoCobro, FORMAS_PAGO, ruta as rutaCalles, textoDescuento,
  TIPOS_NEGOCIO, CENTRO, numeroWhatsapp, avisosAlEntrar, olvidarPush, FOTOS_SOLICITUD,
} from "./comun.js?v=112";

if (!avisoSinConfigurar()) iniciar();
// Estrellas dibujadas (sin emojis): llenas y, si se pide, también las apagadas.
const estrellasVec = (n, conApagadas = false) => [1, 2, 3, 4, 5].filter((k) => conApagadas || k <= n).map((k) => icono("estrella", k <= n ? "" : "apagada")).join("");

function iniciar() {
  let subs = [], ruta = "motos", tarifas = null;
  let motos = [], carreras = [], resenas = [], pagos = [], llamadas = {}, visitas = {}, cedulas = {}, clientes = [], bloqueados = {}, notasClientes = {};
  let mapaVivo = null, marcasVivo = {}, filtroClientes = "", enVivo = {};
  let lugaresPropios = [], mapaLugares = null, reportesPago = [], solicitudes = [];
  let revisiones = [];   // documentos enviados por los motorizados, por aprobar
  let anuncios = [], promos = [];
  let anuncio = null, publicidad = null, toquesPub = 0;
  let negocios = [], productos = [];   // Mercado a tu casa y Comida rápida
  let documentos = {}, califClientes = [];   // documentos de cada motorizado (licencia, médico, RCV, trimestres): fechas, sin fotos
  const DIA = 864e5;

  onAuthStateChanged(auth, async (u) => {
    subs.forEach((f) => f()); subs = [];
    if (!u) { $("#banda-sos")?.remove(); sosVistos.clear(); return pantallaEntrada(); }
    const esAdmin = await getDoc(doc(db, "admins", u.uid)).then((s) => s.exists()).catch(() => false);
    if (!esAdmin) { aviso("Esta cuenta no es de administrador"); return signOut(auth); }
    arrancar(u);
  });

  function pantallaEntrada() {
    $("#cabecera").hidden = true; $("#barra").hidden = true;
    $("#vista").innerHTML = `<div class="entrada">
      <div class="logo">${NOMBRE}</div><div class="logo-sub">Administración</div>
      <form class="caja" id="login"><h2>Entrar</h2>
        <label for="usuario">Correo o usuario</label><input id="usuario" type="email" inputmode="email" autocomplete="username" autocapitalize="none" placeholder="tucorreo@gmail.com">
        <label for="clave">Clave</label><input id="clave" type="password" autocomplete="current-password">
        <button class="boton">Entrar</button></form></div>`;
    $("#login").onsubmit = async (e) => {
      e.preventDefault();
      try { await signInWithEmailAndPassword(auth, correoDe($("#usuario").value), $("#clave").value); }
      catch (err) { console.error(err); aviso(motivoEntrada(err)); }
    };
  }

  async function arrancar() {
    $("#cabecera").hidden = false; $("#barra").hidden = false;
    $("#cabecera").innerHTML = `<div class="dentro"><div><div class="logo">${NOMBRE}</div><div class="logo-sub">Administración</div></div>
      <div class="derecha"><button class="boton secundario chico" id="salir">Salir</button></div></div>`;
    $("#salir").onclick = async () => { await olvidarPush(auth.currentUser && auth.currentUser.uid); signOut(auth); };
    $("#cabecera .derecha").prepend(botonInstalar(), botonTema());
    $$("#barra button").forEach((b) => (b.onclick = () => ir(b.dataset.ruta)));
    tarifas = await leerTarifas();
    // Avisos en el teléfono del admin: SOS, pagos reportados, carreras sin aceptar, reseñas malas y tasa del día.
    avisosAlEntrar(auth.currentUser.uid, "admin");

    // Si fn devuelve false, no hace falta redibujar la pantalla.
    const escuchar = (q, fn) => subs.push(onSnapshot(q, (s) => { if (fn(s) !== false) refrescar(); }, (e) => console.error(e)));
    // La ubicación de los motorizados cambia cada pocos segundos: eso no redibuja el panel.
    const sinUbicacion = (lista) => JSON.stringify(lista.map(({ ubicacion, ...resto }) => resto));
    escuchar(collection(db, "motorizados"), (s) => {
      const antes = sinUbicacion(motos);
      motos = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.nombre.localeCompare(b.nombre));
      publicarAprobadasViejas();
      moverMapaVivo();
      return sinUbicacion(motos) !== antes;
    });
    escuchar(query(collection(db, "carreras"), orderBy("creada", "desc"), limit(100)), (s) => { carreras = s.docs.map((d) => ({ id: d.id, ...d.data() })); });
    escuchar(query(collection(db, "resenas"), orderBy("fecha", "desc"), limit(100)), (s) => { resenas = s.docs.map((d) => ({ id: d.id, ...d.data() })); publicarAprobadasViejas(); });
    escuchar(query(collection(db, "pagos"), orderBy("fecha", "desc"), limit(500)), (s) => { pagos = s.docs.map((d) => ({ id: d.id, ...d.data() })); });
    escuchar(collection(db, "llamadas"), (s) => { llamadas = Object.fromEntries(s.docs.map((d) => [d.id, Number(d.data().n) || 0])); return ruta === "mas"; });
    // Personas que pidieron trabajar como motorizado (desde «Entrar como motorizado»).
    escuchar(query(collection(db, "solicitudes"), where("estado", "==", "pendiente")), (s) => {
      solicitudes = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (fecha(a.creada) || 0) - (fecha(b.creada) || 0));
    });
    // Posición en vivo de los motorizados en carrera (la mandan cada 8 s): solo mueve los pines, no redibuja el panel.
    escuchar(collection(db, "ubicaciones"), (s) => {
      enVivo = Object.fromEntries(s.docs.map((d) => [d.id, d.data()]));
      moverMapaVivo();
      return false;
    });
    escuchar(query(collection(db, "revisiones"), where("estado", "==", "pendiente")), (s) => {
      revisiones = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (fecha(a.enviado) || 0) - (fecha(b.enviado) || 0));
    });
    escuchar(collection(db, "documentos"), (s) => { documentos = Object.fromEntries(s.docs.map((d) => [d.id, d.data()])); });
    escuchar(doc(db, "config", "anuncio"), (d) => { anuncio = d.exists() ? d.data() : null; });
    escuchar(doc(db, "config", "publicidad"), (d) => { publicidad = d.exists() ? d.data() : null; });
    escuchar(collection(db, "anuncios"), (s) => { anuncios = s.docs.map((d) => ({ id: d.id, ...d.data() })); return ruta === "mas" && subMas === "publicidad"; });
    escuchar(query(collection(db, "promos"), orderBy("creado", "desc"), limit(20)), (s) => { promos = s.docs.map((d) => ({ id: d.id, ...d.data() })); return ruta === "mas" && subMas === "publicidad"; });
    subs.push(onSnapshot(doc(db, "stats", "publicidad"), (d) => {
      toquesPub = (d.exists() && d.data().toques) || 0;
      const t = $("#toques-pub"); if (t) t.textContent = toquesPub;
    }, () => {}));
    escuchar(collection(db, "clientes"), (s) => {
      clientes = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      cedulas = Object.fromEntries(clientes.map((c) => [c.id, c.cedula]));
    });
    escuchar(collection(db, "calificacionesClientes"), (s) => {
      califClientes = s.docs.map((d) => d.data());
      notasClientes = {};
      s.docs.map((d) => d.data()).sort((a, b) => (fecha(b.fecha) || 0) - (fecha(a.fecha) || 0)).forEach((n) => {
        const x = (notasClientes[n.clienteUid] ??= { suma: 0, cant: 0, ultimo: null });
        x.suma += n.estrellas; x.cant++;
        if (!x.ultimo && n.comentario) x.ultimo = n;
      });
    });
    escuchar(collection(db, "bloqueados"), (s) => { bloqueados = Object.fromEntries(s.docs.map((d) => [d.id, d.data()])); });
    escuchar(doc(db, "stats", "visitas"), (s) => { visitas = s.exists() ? s.data() : {}; return ruta === "mas"; });
    // Tarifas siempre al día (por si se cambiaron desde otro teléfono), sin redibujar el formulario.
    subs.push(escucharTarifas((t) => { tarifas = t; }));
    escuchar(query(collection(db, "reportesPago"), orderBy("creado", "desc"), limit(60)), (s) => { reportesPago = s.docs.map((d) => ({ id: d.id, ...d.data() })); });
    escuchar(collection(db, "negocios"), (s) => { negocios = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.nombre).localeCompare(b.nombre)); return ruta === "mas" && subMas === "negocios"; });
    escuchar(collection(db, "productos"), (s) => { productos = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.nombre).localeCompare(b.nombre)); pintarProductosAbiertos(); return ruta === "mas" && subMas === "negocios"; });
    escuchar(collection(db, "lugares"), (s) => {
      lugaresPropios = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.n).localeCompare(b.n));
      pintarListaLugares();
      return false;   // no se redibuja toda la pestaña (el mapa se quedaría en blanco)
    });
    ir("motos");
  }

  // Cada snapshot redibuja la pestaña abierta, salvo que se esté escribiendo en un formulario.
  // Alerta SOS de un cliente: banda roja arriba en cualquier pestaña, con sonido.
  const sosVistos = new Set();
  function pintarSos() {
    // Activa si el cliente pidió ayuda después de la última vez que se marcó atendida.
    const t = (x) => (x === true ? Infinity : (fecha(x) || new Date(0)).getTime());
    const activas = carreras.filter((c) => c.sos && c.estado === "aceptada" && (!c.sosAtendido || t(c.sos) > t(c.sosAtendido)));
    let banda = $("#banda-sos");
    if (!activas.length) { if (banda) banda.remove(); return; }
    if (!banda) { banda = document.createElement("div"); banda.id = "banda-sos"; banda.className = "banda-sos"; document.body.prepend(banda); }
    const clave = (c) => `${c.id}:${t(c.sos)}`;
    if (activas.some((c) => !sosVistos.has(clave(c)))) { sonarAlerta(); activas.forEach((c) => sosVistos.add(clave(c))); }
    banda.innerHTML = activas.map((c) => `<div class="sos-item"><b>${icono("alerta")} SOS: ${esc(c.clienteNombre)} en carrera con ${esc(c.motoNombre)} (${esc(c.motoPlaca || "")})</b>
      <div class="botones"><a class="boton chico" href="tel:${esc(c.clienteTel)}">${icono("telefono")} Cliente</a><a class="boton chico" href="tel:${esc(c.motoTel || "")}">${icono("telefono")} Motorizado</a>
      ${c.sosUbic ? `<a class="boton chico" href="https://maps.google.com/?q=${Number(c.sosUbic.lat)},${Number(c.sosUbic.lng)}" target="_blank" rel="noopener">${icono("pin")} Ubicación</a>` : ""}
      <button class="boton chico secundario" data-atendido="${esc(c.id)}">Atendido</button></div></div>`).join("");
    $$("[data-atendido]", banda).forEach((b) => (b.onclick = () => updateDoc(doc(db, "carreras", b.dataset.atendido), { sosAtendido: serverTimestamp() })));
  }

  function refrescar() {
    pintarSos();
    $("#punto-pagos").hidden = !porVencer().length && !reportesPago.some((r) => r.estado === "pendiente");
    $("#punto-resenas").hidden = !resenas.some((r) => !r.aprobada);
    const foco = document.activeElement;
    if (foco && /INPUT|TEXTAREA|SELECT/.test(foco.tagName) && $("#vista").contains(foco)) return;
    if (ruta === "mas" && (subMas === "lugares" || subMas === "tarifas")) return;
    // Publicidad: se redibuja (vistas, toques, avisos) salvo que esté escribiendo un aviso.
    if (ruta === "mas" && subMas === "publicidad" && ($("#form-promo input")?.value || $("#form-promo textarea")?.value)) return;   // no borrar el mapa ni lo que se está escribiendo
    if (!$(".modal")) ir(ruta, true);
  }

  function ir(r, quieto) {
    ruta = r;
    activarBarra(r);
    const y = window.scrollY;
    if (mapaVivo && r !== "motos") { mapaVivo.remove(); mapaVivo = null; marcasVivo = {}; }
    if (mapaLugares) { mapaLugares.remove(); mapaLugares = null; }
    ({ motos: vistaMotos, pagos: vistaPagos, carreras: vistaCarreras, clientes: vistaClientes, resenas: vistaResenas, mas: vistaMas })[r]();
    if (!quieto) transicion();
    window.scrollTo(0, quieto ? y : 0);
  }

  // ---------- Motorizados y cuotas ----------
  const diasRestantes = (m) => { const f = fecha(m.pagadoHasta); return f ? Math.ceil((f - new Date()) / DIA) : -1; };
  const porVencer = () => motos.filter((m) => m.activo && diasRestantes(m) <= 3);
  const telWa = (t) => String(t || "").replace(/\D/g, "");
  const mensajeCobro = (m) => {
    const d = diasRestantes(m);
    const cuando = d <= 0 ? `se venció el ${fechaTexto(m.pagadoHasta)}` : `vence el ${fechaTexto(m.pagadoHasta)}`;
    return `Hola ${m.nombre}, tu quincena de ${NOMBRE} ${cuando}. La cuota es de ${usd(tarifas.cuota)}. Si no se paga, dejas de salir en la app como activo.`;
  };
  const yaPago = (m) => pagos.some((p) => p.motoUid === m.id);
  const estadoPago = (m) => {
    const d = diasRestantes(m);
    if (d <= 0 && !yaPago(m)) return `<span class="pildora mal">Sin pagar</span>`;
    if (d <= 0) return `<span class="pildora mal">Vencido</span>`;
    if (d <= 3) return `<span class="pildora alerta">Vence en ${d} día${d === 1 ? "" : "s"}</span>`;
    return `<span class="pildora ok">Pagado</span>`;
  };

  // ---------- Mapa en vivo de los motorizados ----------
  const ubicOk = (u) => !!u && Number.isFinite(Number(u.lat)) && Number.isFinite(Number(u.lng));
  const colorMoto = (m) => (!habilitado(m) ? "#9ca3af" : m.enCarrera ? "#f59e0b" : m.deTurno === false ? "#6b7280" : "#16a34a");
  const estadoMoto = (m) => (!habilitado(m) ? "No sale en la app" : m.enCarrera ? "Carrera en curso" : m.deTurno === false ? "Descansando" : "Disponible");
  function moverMapaVivo() {
    if (!mapaVivo) return;
    const L = window.L;
    for (const m of motos) {
      const u = posicion(m);
      if (!ubicOk(u)) continue;
      const icono = L.divIcon({ className: "", html: `<div class="pin" style="background:${colorMoto(m)}"><span>${esc(m.nombre.slice(0, 1).toUpperCase())}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 30] });
      const texto = `<b>${esc(m.nombre)}</b><br>${estadoMoto(m)}<br><small>${fechaTexto(u.t)}</small>`;
      if (!marcasVivo[m.id]) marcasVivo[m.id] = L.marker([u.lat, u.lng], { icon: icono }).bindPopup(texto).addTo(mapaVivo);
      else marcasVivo[m.id].setLatLng([u.lat, u.lng]).setIcon(icono).setPopupContent(texto);
    }
    // Quita los pines de motorizados borrados o sin ubicación.
    for (const id of Object.keys(marcasVivo)) if (!motos.some((m) => m.id === id && ubicOk(posicion(m)))) { marcasVivo[id].remove(); delete marcasVivo[id]; }
  }
  // La posición más nueva: la en vivo (si está en carrera) o la de su ficha.
  function posicion(m) {
    const v = enVivo[m.id], f = m.ubicacion;
    if (!ubicOk(v)) return f;
    if (!ubicOk(f)) return v;
    return (fecha(v.t) || 0) >= (fecha(f.t) || 0) ? v : f;
  }

  function vistaMotos() {
    if (mapaVivo) { mapaVivo.remove(); mapaVivo = null; marcasVivo = {}; }
    const conUbic = motos.filter((m) => ubicOk(posicion(m))).length;
    $("#vista").innerHTML = `
      <h1 class="titulo">${icono("pin")} Mapa en vivo</h1>
      <div class="mapa" id="mapa-vivo"></div>
      <div class="leyenda"><span><i style="background:#16a34a"></i>Disponible</span><span><i style="background:#f59e0b"></i>En carrera</span><span><i style="background:#6b7280"></i>Descansando</span><span><i style="background:#9ca3af"></i>No sale</span></div>
      <p class="nota">${conUbic ? `Se ve la última ubicación de ${conUbic} motorizado${conUbic === 1 ? "" : "s"} (se actualiza mientras tienen carrera o la app abierta).` : "Todavía ningún motorizado ha compartido su ubicación."}</p>
      <h1 class="titulo">Motorizados (${motos.length}) · ${motos.filter(habilitado).length} saliendo en la app</h1>
      ${(() => { const mal = motosConFallas();
        return mal.length ? `<div class="banner-aviso docs-aviso">${icono("alerta")}<div><span><b>Documentos por revisar:</b> ${mal.map((m) => `${esc(m.nombre)} (${resumenDocs(documentos[m.id]).t.toLowerCase()})`).join(" · ")}</span>
          <div class="botones"><button class="boton chico" id="copiar-docs">${icono("copiar")} Copiar lista</button>
          <a class="boton chico verde" target="_blank" rel="noopener" href="${esc("https://wa.me/?text=" + encodeURIComponent(listaFallas(mal)))}">${icono("chat")} Enviar por WhatsApp</a></div></div></div>` : ""; })()}
      ${revisiones.length ? `<div class="caja solicitudes-admin"><h2>${icono("tarjeta")} Documentos por aprobar (${revisiones.length})</h2>
        ${revisiones.map((x) => `<div class="fila-solicitud"><div><b>${esc(x.nombre)}</b><small>${esc((DOCUMENTOS.find((d) => d.k === x.tipo) || { t: x.tipo }).t)}${x.vence ? ` · vence ${esc(fechaCorta(x.vence))}` : ""}</small></div>
          <button class="boton chico" data-revisar="${esc(x.id)}">Revisar</button></div>`).join("")}</div>` : ""}
      ${solicitudes.length ? `<div class="caja solicitudes-admin"><h2>${icono("usuario")} Quieren trabajar (${solicitudes.length})</h2>
        ${solicitudes.map((x) => `<div class="fila-solicitud"><div><b>${esc(x.nombre)}</b><small>${esc(x.moto)} · Placa ${esc(x.placa)} · ${esc(telLocal(x.telefono))}</small></div>
          <button class="boton chico" data-solicitud="${x.id}">Ver</button></div>`).join("")}</div>` : ""}
      <button class="boton" id="nuevo">+ Agregar motorizado</button>
      ${motos.some((x) => x.usuario === "prueba") ? "" : `<button class="boton secundario" id="prueba">${icono("moto")} Crear motorizado de prueba</button>`}
      <div class="lista" style="margin-top:12px">${motos.map((m) => `
        <article class="tarjeta"><div class="avatar" data-foto-moto="${m.id}">${esc(String(m.nombre).split(" ").slice(0, 2).map((x) => x[0] || "").join("").toUpperCase())}</div><div class="info">
          <h3>${esc(m.nombre)} ${habilitado(m) ? `<span class="pildora ok">En la app</span>` : `<span class="pildora mal">No sale</span>`}${m.verificado ? ` <span class="pildora verificado">${icono("check")} Verificado</span>` : ""}${m.enCarrera ? ` <span class="pildora ocupado">Carrera en curso</span>` : m.deTurno === false ? ` <span class="pildora">Descansando</span>` : ""}</h3>
          <p>Usuario: <b>${esc(m.usuario)}</b> · ${icono("telefono")} ${esc(m.telefono)}</p>
          <p>${icono("moto")} ${esc(m.moto)}${m.color ? ` · ${esc(m.color)}` : ""} · Placa ${esc(m.placa)} · <span class="rating">${estrellas(m)}</span></p>
          ${(() => { const r = resumenDocs(documentos[m.id]); return `<p><span class="pildora ${r.c}" style="cursor:pointer" data-docs="${m.id}">${icono("tarjeta")} ${r.t}</span>
            ${r.n >= 1 && /^\+58\d{10}$/.test(m.telefono || "") ? ` <a class="pildora wa-docs" target="_blank" rel="noopener" href="${esc(enlaceWhatsapp(m.telefono, mensajeFallas(m)))}">${icono("chat")} Pedirle por WhatsApp</a>` : ""}</p>`; })()}
          ${m.pagoMovil && m.pagoMovil.telefono ? `<p>${icono("telefono")} Pago móvil: ${esc(m.pagoMovil.banco)} · ${esc(m.pagoMovil.telefono)} · ${esc(m.pagoMovil.cedula)}</p>` : ""}
          ${insigniasSeguridad(m) || Object.keys(m.malos || {}).length ? `<div class="etiquetas">${insigniasSeguridad(m, 3)}${Object.entries(m.malos || {}).filter(([, n]) => n > 0).map(([k, n]) => `<span class="pildora riesgo">${icono("alerta")} ${esc((ASPECTOS.malos.find((a) => a.k === k) || { t: k }).t)} (${n})</span>`).join("")}</div>` : ""}
          ${!m.activo && m.motivoBloqueo ? `<p class="texto-rojo">${icono("bloquear")} Bloqueado: ${esc(m.motivoBloqueo)}</p>` : ""}
          <p>${estadoPago(m)} · ${llamadas[m.id] || 0} llamadas</p></div>
          <div class="acciones">
            <button class="boton ${m.activo ? "peligro" : "verde"}" data-activo="${m.id}">${m.activo ? "Desactivar" : "Activar"}</button>
            <button class="boton secundario" data-editar="${m.id}">Editar</button>
            <button class="boton secundario" data-fotos="${m.id}">${icono("usuario")} Fotos</button>
            <button class="boton secundario" data-docs="${m.id}">${icono("tarjeta")} Documentos</button>
            <button class="boton secundario" data-verificar="${m.id}">${icono("check")} ${m.verificado ? "Quitar verificado" : "Verificar"}</button></div>
        </article>`).join("") || `<div class="vacio">${icono("moto")}Aún no hay motorizados.</div>`}</div>`;
    mapaVivo = nuevoMapa("mapa-vivo");
    moverMapaVivo();
    const puntos = motos.map(posicion).filter(ubicOk).map((u) => [Number(u.lat), Number(u.lng)]);
    if (puntos.length > 1) mapaVivo.fitBounds(window.L.latLngBounds(puntos).pad(0.3), { animate: false });
    else if (puntos.length === 1) mapaVivo.setView(puntos[0], 15, { animate: false });
    $("#nuevo").onclick = () => formularioMoto();
    $$("[data-solicitud]").forEach((b) => (b.onclick = () => verSolicitud(solicitudes.find((x) => x.id === b.dataset.solicitud))));
    if ($("#prueba")) $("#prueba").onclick = () => crearMotoPrueba($("#prueba"));
    $$("[data-activo]").forEach((b) => (b.onclick = () => {
      const m = motos.find((x) => x.id === b.dataset.activo);
      if (m.activo) {
        // Al desactivar se puede escribir el motivo: el motorizado lo ve en su app.
        const motivo = prompt(`Motivo para desactivar a ${m.nombre} (lo verá en su app). Déjalo vacío si solo está de reposo:`, "");
        if (motivo === null) return;
        updateDoc(doc(db, "motorizados", m.id), { activo: false, motivoBloqueo: motivo.trim().slice(0, 120) });
      } else updateDoc(doc(db, "motorizados", m.id), { activo: true, motivoBloqueo: "" });
    }));
    $$("[data-verificar]").forEach((b) => (b.onclick = async () => {
      const m = motos.find((x) => x.id === b.dataset.verificar);
      if (!m.verificado) {
        const f = await fotosDe(m.id);
        const ced = await getDoc(doc(db, "documentos", m.id, "fotos", "cedula")).then((d) => d.exists() && !!d.data().foto).catch(() => false);
        const falta = [!f.persona && "selfie", !f.moto && "foto de la moto con placa", !ced && "foto de la cédula"].filter(Boolean);
        if (falta.length && !confirm(`A ${m.nombre} le falta: ${falta.join(", ")}.\n\n¿Marcarlo como verificado de todos modos?`)) return;
        if (!falta.length && !confirm(`¿Revisaste que la selfie, la moto con la placa y la cédula de ${m.nombre} coinciden? Los pasajeros verán «Verificado».`)) return;
      }
      updateDoc(doc(db, "motorizados", m.id), { verificado: !m.verificado }).then(() => aviso(m.verificado ? "Ya no sale como verificado" : `${m.nombre} sale como verificado`), () => aviso("No se pudo guardar"));
    }));
    $$("[data-editar]").forEach((b) => (b.onclick = () => formularioMoto(motos.find((x) => x.id === b.dataset.editar))));
    $$("[data-fotos]").forEach((b) => (b.onclick = () => fotosMoto(motos.find((x) => x.id === b.dataset.fotos))));
    $$("[data-docs]").forEach((b) => (b.onclick = () => documentosMoto(motos.find((x) => x.id === b.dataset.docs))));
    $$("[data-revisar]").forEach((b) => (b.onclick = () => revisarDocumento(revisiones.find((x) => x.id === b.dataset.revisar))));
    if ($("#copiar-docs")) $("#copiar-docs").onclick = async () => {
      const texto = listaFallas(motosConFallas());
      try { await navigator.clipboard.writeText(texto); aviso("Lista copiada: pégala en WhatsApp"); }
      catch { prompt("Copia la lista:", texto); }
    };
    pintarFotos();
  }

  // ---------- Pagos de la cuota ----------
  function vistaPagos() {
    const avisos = porVencer();
    const orden = [...motos].sort((a, b) => diasRestantes(a) - diasRestantes(b));
    const reportados = reportesPago.filter((r) => r.estado === "pendiente");
    $("#vista").innerHTML = `
      ${reportados.length ? `<h1 class="titulo">${icono("check")} Pagos reportados (${reportados.length})</h1>
        <p class="nota">Revisa en tu banco que llegó el pago y apruébalo: se le suman ${tarifas.diasCuota} días.</p>
        <div class="lista">${reportados.map((r) => `<article class="tarjeta"><div class="info"><h3>${esc(r.nombre)}</h3>
          <p><b>Ref. ${esc(r.referencia)}</b> · ${r.moneda === "bs" ? bs(r.monto) : usd(r.monto)} · ${esc(r.fechaPago || "")}</p><p class="nota">Reportado ${fechaTexto(r.creado)}</p></div>
          <div class="acciones"><button class="boton verde" data-aprobar-pago="${esc(r.id)}">Aprobar</button><button class="boton peligro" data-rechazar-pago="${esc(r.id)}">Rechazar</button></div></article>`).join("")}</div>` : ""}
      ${avisos.length ? `<h1 class="titulo">${icono("alerta")} Por vencer o vencidas (${avisos.length})</h1><div class="lista">${avisos.map((m) => `
        <article class="tarjeta"><div class="info"><h3>${esc(m.nombre)}</h3><p>${estadoPago(m)} · ${fechaPago(m)}</p></div>
          <div class="acciones">
            <a class="boton verde" href="https://wa.me/${telWa(m.telefono)}?text=${encodeURIComponent(mensajeCobro(m))}" target="_blank" rel="noopener">Avisar por WhatsApp</a>
            <button class="boton" data-pago="${m.id}">Registrar pago</button></div>
        </article>`).join("")}</div>` : ""}
      <h1 class="titulo">Registrar pago</h1>
      <p class="nota">Cuota de ${usd(tarifas.cuota)} cada ${tarifas.diasCuota} días. Al registrar, se le suman ${tarifas.diasCuota} días desde que vence (o desde hoy si ya venció).</p>
      <div class="lista">${orden.map((m) => `
        <article class="tarjeta"><div class="info"><h3>${esc(m.nombre)}</h3><p>${estadoPago(m)} · ${fechaPago(m)}</p></div>
          <button class="boton chico" data-pago="${m.id}">${icono("tarjeta")} Pago ${usd(tarifas.cuota)}</button>
        </article>`).join("") || `<div class="vacio">${icono("tarjeta")}Aún no hay motorizados.</div>`}</div>
      <h1 class="titulo">Últimos pagos</h1>
      <div class="caja"><table class="tabla"><tr><th>Fecha</th><th>Motorizado</th><th class="num">Monto</th></tr>
        ${pagos.slice(0, 30).map((p) => `<tr><td>${fechaTexto(p.fecha)}</td><td>${esc(p.nombre)}</td><td class="num">${usd(p.monto)}</td></tr>`).join("") || `<tr><td colspan="3">Todavía no hay pagos</td></tr>`}
      </table></div>`;
    $$("[data-pago]").forEach((b) => (b.onclick = () => registrarPago(motos.find((x) => x.id === b.dataset.pago))));
    $$("[data-aprobar-pago]").forEach((b) => (b.onclick = async () => {
      const r = reportesPago.find((x) => x.id === b.dataset.aprobarPago);
      const m = motos.find((x) => x.id === r.motoUid);
      if (!m) return aviso("Ese motorizado ya no existe");
      await registrarPago(m, r);
    }));
    $$("[data-rechazar-pago]").forEach((b) => (b.onclick = async () => {
      const motivo = prompt("¿Por qué lo rechazas? (lo verá el motorizado)", "No llegó el pago");
      if (motivo === null) return;
      try {
        // Solo si sigue pendiente (otro teléfono pudo aprobarlo mientras se escribía el motivo).
        await runTransaction(db, async (tx) => {
          const ref = doc(db, "reportesPago", b.dataset.rechazarPago);
          const d = await tx.get(ref);
          if (!d.exists() || d.data().estado !== "pendiente") throw new Error("Ese pago ya fue revisado");
          tx.update(ref, { estado: "rechazado", motivo: motivo.trim().slice(0, 200), revisado: serverTimestamp() });
        });
        aviso("Reporte rechazado");
      } catch (e) { console.error(e); aviso(e.message && !e.code ? e.message : "No se pudo rechazar. Intenta de nuevo."); }
    }));
  }
  const fechaPago = (m) => (yaPago(m) || diasRestantes(m) > 0 ? `pagado hasta ${fechaTexto(m.pagadoHasta)}` : "nunca ha pagado");

  // Fotos del motorizado y de su moto: el cliente las ve en el perfil y cuando le aceptan la carrera.
  async function fotosMoto(m) {
    const actuales = await fotosDe(m.id);
    const nuevas = { ...actuales };
    const fondo = document.createElement("div");
    fondo.className = "modal";
    const cuadro = (k, titulo) => `<label class="foto-subir"><span class="foto-vista" data-vista="${k}" style="${nuevas[k] ? `background-image:url('${nuevas[k]}')` : ""}">${nuevas[k] ? "" : icono(k === "moto" ? "moto" : "usuario")}</span>
      <b>${titulo}</b><small>Toca para elegir</small><input type="file" accept="image/*" data-archivo="${k}" hidden></label>`;
    fondo.innerHTML = `<div class="ventana"><h2>Fotos de ${esc(m.nombre)}</h2>
      <div class="fotos-dos">${cuadro("persona", "Selfie del motorizado")}${cuadro("moto", "Moto con la placa visible")}</div>
      <p class="nota">Que se vea bien la cara y la moto con la placa. Los pasajeros las ven en grande al subir. La cédula va en «Documentos» (solo la ves tú).</p>
      <button class="boton" data-ok>Guardar fotos</button><button class="boton secundario" data-no>Cancelar</button></div>`;
    document.body.append(fondo);
    $$("[data-archivo]", fondo).forEach((inp) => (inp.onchange = async () => {
      const a = inp.files[0]; if (!a) return;
      try {
        nuevas[inp.dataset.archivo] = await achicarFoto(a);
        const v = $(`[data-vista=${inp.dataset.archivo}]`, fondo);
        v.style.backgroundImage = `url('${nuevas[inp.dataset.archivo]}')`; v.innerHTML = "";
      } catch { aviso("No se pudo leer esa imagen"); }
    }));
    $("[data-no]", fondo).onclick = () => fondo.remove();
    $("[data-ok]", fondo).onclick = async () => {
      try {
        await setDoc(doc(db, "fotos", m.id), { persona: nuevas.persona || null, moto: nuevas.moto || null, actualizado: serverTimestamp() });
        olvidarFotos(m.id); fondo.remove(); aviso("Fotos guardadas"); ir(ruta, true);
      } catch (e) { console.error(e); aviso("No se pudieron guardar. ¿Publicaste las reglas nuevas?"); }
    };
  }

  // ---------- Lista de documentos pendientes (para pedirlos por WhatsApp) ----------
  const motosConFallas = () => motos.filter((m) => m.usuario !== "prueba" && resumenDocs(documentos[m.id]).n >= 1);
  const telLocal = (t) => (/^\+58\d{10}$/.test(t || "") ? `0${t.slice(3, 6)}-${t.slice(6)}` : t || "");
  // Solo lo que falta, está vencido o vence pronto.
  const pendientes = (m) => resumenDocs(documentos[m.id]).est.filter((x) => x.e.n >= 1)
    .map((x) => `• ${x.t}: ${x.e.n === 3 ? "falta" : x.e.t.charAt(0).toLowerCase() + x.e.t.slice(1)}`);
  function listaFallas(lista) {
    const hoy = new Date().toLocaleDateString("es-VE", { day: "numeric", month: "long", year: "numeric" });
    return `*Whereapp · Documentos pendientes*\n_${hoy}_\n\n`
      + lista.map((m) => `*${m.nombre}*${m.telefono ? ` (${telLocal(m.telefono)})` : ""}\n${pendientes(m).join("\n")}`).join("\n\n")
      + `\n\nPor favor, traigan o envíen foto de los documentos pendientes para tenerlos al día. ¡Gracias!`;
  }
  const mensajeFallas = (m) => `Hola ${String(m.nombre).split(" ")[0]}, te escribe Whereapp. Para seguir trabajando con la app necesitamos que tengas al día estos documentos:\n\n${pendientes(m).join("\n")}\n\nEnvíanos la foto por aquí o tráelos cuando puedas. ¡Gracias!`;

  // Documentos del motorizado: foto de cada uno y su fecha de vencimiento (solo los ve el admin y el motorizado).
  // Aprobar o rechazar un documento que envió el motorizado.
  function revisarDocumento(x) {
    if (!x) return;
    const tipo = DOCUMENTOS.find((d) => d.k === x.tipo);
    if (!tipo) return;
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<div class="ventana"><h2>${icono("tarjeta")} ${esc(tipo.t)}</h2>
      <p><b>${esc(x.nombre)}</b> · enviado el ${fechaTexto(x.enviado)}</p>
      <img alt="Foto del documento" style="width:100%;border-radius:12px">
      ${tipo.sinVence ? "" : `<label for="rev-vence">${tipo.fecha} (corrígela si no coincide con la foto)</label><input type="date" id="rev-vence" value="${esc(x.vence || "")}">`}
      <button class="boton verde" data-si>${icono("check")} Aprobar</button>
      <button class="boton secundario" data-mal>Rechazar</button><button class="boton secundario" data-no>Cerrar</button></div>`;
    $("img", fondo).src = x.foto;
    document.body.append(fondo);
    $("[data-no]", fondo).onclick = () => fondo.remove();
    const ref = doc(db, "revisiones", x.id);
    $("[data-mal]", fondo).onclick = async () => {
      const motivo = prompt("¿Por qué no se aprueba? (lo verá el motorizado)", "La foto no se lee bien");
      if (motivo === null) return;
      try { await updateDoc(ref, { estado: "rechazado", motivo: motivo.trim().slice(0, 120), foto: "", revisado: serverTimestamp() }); fondo.remove(); aviso("Rechazado"); }
      catch (e) { console.error(e); aviso("No se pudo guardar"); }
    };
    $("[data-si]", fondo).onclick = async () => {
      const vence = tipo.sinVence ? null : $("#rev-vence", fondo).value;
      if (!tipo.sinVence && !vence) return aviso("Pon la fecha");
      const bt = $("[data-si]", fondo); bt.disabled = true;
      try {
        const previo = await getDoc(doc(db, "documentos", x.motoUid));
        const datos = { ...(previo.exists() ? previo.data() : {}), [x.tipo]: { vence, tiene: true }, actualizado: serverTimestamp() };
        const lote = writeBatch(db);
        lote.set(doc(db, "documentos", x.motoUid), datos);
        lote.set(doc(db, "documentos", x.motoUid, "fotos", x.tipo), { foto: x.foto, actualizado: serverTimestamp() });
        lote.update(doc(db, "motorizados", x.motoUid), { docsHasta: finDocumentos(datos) });
        lote.update(ref, { estado: "aprobado", vence, foto: "", revisado: serverTimestamp() });
        await lote.commit();
        fondo.remove(); aviso("Documento aprobado");
      } catch (e) { console.error(e); bt.disabled = false; aviso("No se pudo aprobar"); }
    };
  }

  async function documentosMoto(m) {
    if (!m) return;
    const resumen = { ...(documentos[m.id] || {}) };
    const fotos = {}, nuevas = {};
    const fondo = document.createElement("div");
    fondo.className = "modal";
    const fila = (x) => {
      const d = resumen[x.k] || {}, e = estadoDoc(d, x);
      return `<div class="doc-fila" data-doc="${x.k}">
        <label class="doc-foto" title="Toca para elegir la foto"><span class="foto-vista" data-vista="${x.k}">${icono("tarjeta")}</span><input type="file" accept="image/*" data-archivo="${x.k}" hidden></label>
        <div class="doc-info"><b>${esc(x.t)}</b><span class="pildora ${e.c}" data-estado="${x.k}">${e.t}</span>
          ${x.sinVence ? `<p class="nota">No vence: solo sube la foto.</p>` : `<label>${x.fecha}</label><input type="date" data-vence="${x.k}" value="${esc(d.vence || "")}">`}
          <button type="button" class="enlace" data-ver="${x.k}" hidden>Ver foto grande</button></div></div>`;
    };
    fondo.innerHTML = `<div class="ventana"><h2>Documentos de ${esc(m.nombre)}</h2>
      <p class="nota">Toca el cuadro de cada documento para subir su foto y pon la fecha. Solo los ves tú; el motorizado ve si los tiene al día.</p>
      <div class="docs-lista">${DOCUMENTOS.map(fila).join("")}</div>
      <button class="boton" data-ok>Guardar documentos</button><button class="boton secundario" data-no>Cerrar</button></div>`;
    document.body.append(fondo);
    const pintarFoto = (k) => {
      const url = nuevas[k] || fotos[k];
      const v = $(`[data-vista=${k}]`, fondo);
      if (url) { v.style.backgroundImage = `url('${url}')`; v.innerHTML = ""; }
      $(`[data-ver=${k}]`, fondo).hidden = !url;
    };
    const pintarEstado = (k) => {
      const d = { ...(resumen[k] || {}), vence: $(`[data-vence=${k}]`, fondo)?.value || null, tiene: !!(nuevas[k] || fotos[k] || (resumen[k] || {}).tiene) };
      const e = estadoDoc(d, DOCUMENTOS.find((x) => x.k === k)), el = $(`[data-estado=${k}]`, fondo);
      el.className = `pildora ${e.c}`; el.textContent = e.t;
    };
    // Las fotos se cargan aparte (pesan más que las fechas).
    DOCUMENTOS.forEach((x) => getDoc(doc(db, "documentos", m.id, "fotos", x.k)).then((d) => { if (d.exists() && d.data().foto) { fotos[x.k] = d.data().foto; pintarFoto(x.k); } }).catch(() => {}));
    $$("[data-archivo]", fondo).forEach((inp) => (inp.onchange = async () => {
      const a = inp.files[0]; if (!a) return;
      // Más grande que las fotos de perfil para poder leer el documento.
      try { nuevas[inp.dataset.archivo] = await achicarFoto(a, 1280); pintarFoto(inp.dataset.archivo); pintarEstado(inp.dataset.archivo); }
      catch { aviso("No se pudo leer esa imagen"); }
    }));
    $$("[data-vence]", fondo).forEach((i) => (i.oninput = () => pintarEstado(i.dataset.vence)));
    $$("[data-ver]", fondo).forEach((b) => (b.onclick = () => {
      const url = nuevas[b.dataset.ver] || fotos[b.dataset.ver]; if (!url) return;
      const v = document.createElement("div"); v.className = "modal visor-doc";
      v.innerHTML = `<img src="${url}" alt=""><button class="boton secundario" data-cerrar>Cerrar</button>`;
      document.body.append(v); $("[data-cerrar]", v).onclick = () => v.remove();
    }));
    $("[data-no]", fondo).onclick = () => fondo.remove();
    $("[data-ok]", fondo).onclick = async () => {
      const bt = $("[data-ok]", fondo); bt.disabled = true;
      try {
        const lote = writeBatch(db);
        const datos = { actualizado: serverTimestamp() };
        DOCUMENTOS.forEach((x) => {
          datos[x.k] = { vence: $(`[data-vence=${x.k}]`, fondo)?.value || null, tiene: !!(nuevas[x.k] || fotos[x.k] || (resumen[x.k] || {}).tiene) };
          if (nuevas[x.k]) lote.set(doc(db, "documentos", m.id, "fotos", x.k), { foto: nuevas[x.k], actualizado: serverTimestamp() });
        });
        lote.set(doc(db, "documentos", m.id), datos);
        lote.update(doc(db, "motorizados", m.id), { docsHasta: finDocumentos(datos) });   // vencidos: deja de salir en la app
        await lote.commit();
        fondo.remove(); aviso("Documentos guardados");
      } catch (e) { console.error(e); aviso("No se pudieron guardar. ¿Publicaste las reglas nuevas?"); bt.disabled = false; }
    };
  }

  let registrando = false;
  async function registrarPago(m, reporte = null) {
    if (registrando) return;
    if (!confirm(reporte ? `¿Aprobar el pago de ${m.nombre}: ${reporte.moneda === "bs" ? `Bs ${reporte.monto}` : usd(reporte.monto)} (ref. ${reporte.referencia})? Se le suman ${tarifas.diasCuota} días.`
      : `¿Registrar pago de ${usd(tarifas.cuota)} de ${m.nombre}? Se le suman ${tarifas.diasCuota} días.`)) return;
    registrando = true;
    try {
    // En una transacción: lee la fecha actual de pago y, si es un reporte, que siga pendiente (evita sumar dos veces).
    let hasta;
    await runTransaction(db, async (tx) => {
      const mRef = doc(db, "motorizados", m.id);
      const md = await tx.get(mRef);
      if (!md.exists()) throw new Error("Ese motorizado ya no existe");
      if (reporte) {
        const rd = await tx.get(doc(db, "reportesPago", reporte.id));
        if (!rd.exists() || rd.data().estado !== "pendiente") throw new Error("Ese pago ya fue revisado");
      }
      const desde = new Date(Math.max(Date.now(), (fecha(md.data().pagadoHasta) || new Date(0)).getTime()));
      hasta = new Date(desde.getTime() + tarifas.diasCuota * DIA);
      const lote = tx;
      lote.update(mRef, { pagadoHasta: Timestamp.fromDate(hasta) });
      lote.set(doc(collection(db, "pagos")), { motoUid: m.id, nombre: m.nombre, monto: tarifas.cuota, desde: Timestamp.fromDate(desde), hasta: Timestamp.fromDate(hasta), fecha: serverTimestamp(),
        ...(reporte ? { referencia: reporte.referencia, montoReportado: reporte.monto, monedaReportada: reporte.moneda } : {}) });
      if (reporte) lote.update(doc(db, "reportesPago", reporte.id), { estado: "aprobado", revisado: serverTimestamp() });
    });
    aviso(`Pago registrado. Pagado hasta ${fechaTexto(hasta)}`);
    } catch (e) { console.error(e); aviso(e.message && !e.code ? e.message : "No se pudo registrar el pago. Intenta de nuevo."); }
    finally { registrando = false; }
  }

  function normalizarTel(v) {
    let d = String(v).replace(/\D/g, "");
    if (d.startsWith("58")) d = d.slice(2);
    if (d.startsWith("0")) d = d.slice(1);
    return d.length === 10 ? "+58" + d : null;
  }

  // Crea la cuenta del motorizado (usuario y clave) y su ficha.
  async function crearMoto(datos, usuario, clave, { pagado = false, activo = false, dias = tarifas.diasCuota, cobrar = true } = {}) {
    usuario = String(usuario).trim().toLowerCase();
    if (motos.some((x) => x.usuario === usuario)) throw new Error("Ese usuario ya existe");
    // Se usa una segunda conexión para crear la cuenta sin cerrar la sesión del admin.
    const authSeg = authSecundaria();
    try {
      const cred = await createUserWithEmailAndPassword(authSeg, correoDe(usuario), clave);
      try {
        await setDoc(doc(db, "motorizados", cred.user.uid), {
          ...datos, usuario, activo, ratingSum: 0, ratingCount: 0, creado: serverTimestamp(),
          pagadoHasta: Timestamp.fromDate(new Date(Date.now() + (pagado ? dias * DIA : 0))),
        });
      } catch (e) {
        // Sin ficha la cuenta quedaría huérfana y el usuario "ocupado": se borra para poder reintentar.
        await deleteUser(cred.user).catch(() => {});
        throw e;
      }
      if (pagado && cobrar) await addDoc(collection(db, "pagos"), { motoUid: cred.user.uid, nombre: datos.nombre, monto: tarifas.cuota, fecha: serverTimestamp() });
      return cred.user.uid;
    } finally {
      await signOut(authSeg).catch(() => {});
      await deleteApp(authSeg.app).catch(() => {});
    }
  }

  // ---------- Solicitudes: ver los datos y fotos, y con un botón crear la cuenta con todo ----------
  function verSolicitud(x) {
    if (!x) return;
    const fotos = {};
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<div class="ventana"><h2>${icono("usuario")} ${esc(x.nombre)}</h2>
      <div class="fila"><span>Teléfono</span><b>${esc(telLocal(x.telefono))}</b></div>
      <div class="fila"><span>Cédula</span><b>${esc(x.cedula)}</b></div>
      <div class="fila"><span>Moto</span><b>${esc(x.moto)}${x.color ? ` · ${esc(x.color)}` : ""}</b></div>
      <div class="fila"><span>Placa</span><b>${esc(x.placa)}</b></div>
      <div class="fila"><span>Envió</span><b>${fechaTexto(x.creada)}</b></div>
      <div class="fotos-solicitud">${FOTOS_SOLICITUD.map((f) => `<button type="button" class="doc-foto" data-ver="${f.k}"><span class="foto-vista" data-vista="${f.k}">${icono("reloj")}</span><small>${esc(f.t.replace(" (si lo tienes)", ""))}</small></button>`).join("")}</div>
      <p class="nota">«Aprobar y agregar» crea su cuenta (usuario y clave automáticos), le pasa sus fotos y documentos, lo marca verificado y te deja el mensaje listo para mandarle por WhatsApp. Su cuota la registras en Pagos.</p>
      <button class="boton verde" data-aprobar>${icono("check")} Aprobar y agregar</button>
      <a class="boton secundario" target="_blank" rel="noopener" href="${esc(enlaceWhatsapp(x.telefono, `Hola ${String(x.nombre).split(" ")[0]}, te escribo de ${NOMBRE} por tu solicitud para trabajar como motorizado.`))}">${icono("chat")} Escribirle por WhatsApp</a>
      <button class="boton peligro" data-rechazar>Rechazar</button>
      <button class="boton secundario" data-cerrar>Cerrar</button></div>`;
    document.body.append(fondo);
    const cerrar = () => { fondo.remove(); ir(ruta, true); };
    $("[data-cerrar]", fondo).onclick = cerrar;
    FOTOS_SOLICITUD.forEach((f) => getDoc(doc(db, "solicitudes", x.id, "fotos", f.k)).then((d) => {
      const v = $(`[data-vista=${f.k}]`, fondo);
      if (d.exists() && d.data().foto) { fotos[f.k] = d.data().foto; v.style.backgroundImage = `url('${fotos[f.k]}')`; v.innerHTML = ""; v.classList.add("con-foto"); }
      else v.innerHTML = `<small>No envió</small>`;
    }).catch(() => {}));
    $$("[data-ver]", fondo).forEach((b) => (b.onclick = () => {
      const url = fotos[b.dataset.ver]; if (!url) return;
      const v = document.createElement("div"); v.className = "modal visor-doc";
      v.innerHTML = `<img src="${url}" alt=""><button class="boton secundario" data-cerrar>Cerrar</button>`;
      document.body.append(v); $("[data-cerrar]", v).onclick = () => v.remove();
    }));
    $("[data-rechazar]", fondo).onclick = async () => {
      const motivo = prompt("¿Por qué no se aprueba? (lo verá la persona)", "Faltan documentos");
      if (motivo === null) return;
      try {
        await updateDoc(doc(db, "solicitudes", x.id), { estado: "rechazada", motivo: motivo.trim().slice(0, 200), revisada: serverTimestamp() });
        aviso("Solicitud rechazada"); cerrar();
      } catch (e) { console.error(e); aviso("No se pudo guardar. ¿Publicaste las reglas nuevas?"); }
    };
    $("[data-aprobar]", fondo).onclick = async () => {
      if (motos.some((m) => m.telefono === x.telefono)) return aviso("Ya hay un motorizado con ese teléfono");
      const bt = $("[data-aprobar]", fondo); bt.disabled = true; bt.textContent = "Creando la cuenta…";
      // Usuario: nombre.apellido sin acentos (si ya existe, se le suma un número). Clave: 8 letras y números al azar.
      const base = String(x.nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, "").trim().split(/\s+/).slice(0, 2).join(".") || "moto";
      const clave = Math.random().toString(36).slice(2, 6) + Math.floor(1000 + Math.random() * 9000);
      let usuario = base, uid = null;
      for (let n = 1; n <= 9 && !uid; n++) {
        usuario = n === 1 ? base : `${base}${n}`;
        if (motos.some((m) => m.usuario === usuario)) continue;
        try {
          uid = await crearMoto({ nombre: x.nombre, telefono: x.telefono, moto: x.moto, placa: x.placa, color: x.color || "" }, usuario, clave, { activo: true });
        } catch (e) { if (e.code !== "auth/email-already-in-use") { console.error(e); bt.disabled = false; bt.textContent = "Aprobar y agregar"; return aviso("No se pudo crear la cuenta: " + motivoEntrada(e)); } }
      }
      if (!uid) { bt.disabled = false; bt.textContent = "Aprobar y agregar"; return aviso("No se encontró un usuario libre. Agrégalo a mano."); }
      bt.textContent = "Pasando fotos y documentos…";
      try {
        const lote = writeBatch(db);
        lote.set(doc(db, "fotos", uid), { persona: fotos.persona || null, moto: fotos.moto || null, actualizado: serverTimestamp() });
        const resumen = { actualizado: serverTimestamp() };
        DOCUMENTOS.forEach((d) => {
          resumen[d.k] = { vence: null, tiene: !!fotos[d.k] };
          if (fotos[d.k]) lote.set(doc(db, "documentos", uid, "fotos", d.k), { foto: fotos[d.k], actualizado: serverTimestamp() });
        });
        lote.set(doc(db, "documentos", uid), resumen);
        lote.update(doc(db, "motorizados", uid), { verificado: true });
        lote.update(doc(db, "solicitudes", x.id), { estado: "aprobada", motoUid: uid, usuario, revisada: serverTimestamp() });
        await lote.commit();
      } catch (e) { console.error(e); aviso("La cuenta se creó, pero no se pasaron las fotos. Súbelas en Fotos y Documentos."); }
      olvidarFotos(uid);
      const msj = `¡Hola ${String(x.nombre).split(" ")[0]}! Fuiste aprobado para trabajar con ${NOMBRE}.\n\nEntra en la app → «Entrar como motorizado» con:\nUsuario: ${usuario}\nClave: ${clave}\n\nAntes de salir a trabajar, paga tu cuota y ponle la fecha de vencimiento a tus documentos.`;
      $(".ventana", fondo).innerHTML = `<h2>${icono("check")} ${esc(x.nombre)} ya es motorizado</h2>
        <div class="fila"><span>Usuario</span><b>${esc(usuario)}</b></div><div class="fila"><span>Clave</span><b>${esc(clave)}</b></div>
        <p class="nota">Mándale sus datos para entrar. Después registra su cuota en Pagos y ponle las fechas de vencimiento en Documentos.</p>
        <a class="boton verde" target="_blank" rel="noopener" href="${esc(enlaceWhatsapp(x.telefono, msj))}">${icono("chat")} Enviarle usuario y clave por WhatsApp</a>
        <button class="boton secundario" data-cerrar>Listo</button>`;
      $("[data-cerrar]", fondo).onclick = cerrar;
    };
  }

  async function crearMotoPrueba(boton) {
    boton.disabled = true;
    try {
      // Clave al azar (la de antes estaba escrita en el código público y cualquiera podía entrar).
      const clave = "p" + Math.random().toString(36).slice(2, 9);
      await crearMoto(
        { nombre: "Motorizado de Prueba", telefono: "+584140000000", moto: "Moto de prueba", placa: "PRUEBA1" },
        "prueba", clave, { pagado: true, activo: true, dias: 30, cobrar: false });
      alert(`Motorizado de prueba creado.\n\nUsuario: prueba\nClave: ${clave}\n\nAnótala. Desactívalo cuando termines de probar: mientras esté activo, los clientes lo ven.`);
    } catch (err) {
      console.error(err);
      aviso(err.code === "auth/email-already-in-use" ? "El usuario «prueba» ya existe" : err.message || "No se pudo crear");
      boton.disabled = false;
    }
  }

  function formularioMoto(m) {
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<form class="ventana"><h2>${m ? "Editar motorizado" : "Nuevo motorizado"}</h2>
      <label>Nombre</label><input name="nombre" value="${esc(m?.nombre)}" required>
      <label>Teléfono</label><input name="telefono" type="tel" value="${esc(m?.telefono)}" placeholder="0414-1234567" required>
      <div class="dos"><div><label>Moto</label><input name="moto" value="${esc(m?.moto)}" placeholder="Bera SBR 150"></div>
      <div><label>Placa</label><input name="placa" value="${esc(m?.placa)}"></div></div>
      <label>Color de la moto</label><input name="color" maxlength="30" placeholder="Ej.: Roja con negro" value="${esc(m?.color)}">
      ${m ? `<p class="nota">Usuario: <b>${esc(m.usuario)}</b>. Para cambiar la clave, hazlo en la consola de Firebase (Authentication → Usuarios). Si lo borras, ese usuario no se puede volver a crear.</p>` : `
      <div class="dos"><div><label>Usuario</label><input name="usuario" autocapitalize="none" required></div>
      <div><label>Clave (mín. 6)</label><input name="clave" minlength="6" required></div></div>
      <p class="nota">El pago de la quincena se registra en la pestaña Pagos.</p>`}
      <button class="boton">${m ? "Guardar" : "Crear motorizado"}</button>
      ${m ? `<button type="button" class="boton peligro" data-borrar>Eliminar motorizado</button>` : ""}
      <button type="button" class="boton secundario" data-cerrar>Cerrar</button></form>`;
    document.body.append(fondo);
    const f = $("form", fondo);
    const cerrar = () => { fondo.remove(); ir(ruta, true); };
    $("[data-cerrar]", fondo).onclick = cerrar;
    const borrar = $("[data-borrar]", fondo);
    if (borrar) borrar.onclick = async () => {
      if (m.enCarrera || carreras.some((c) => c.motoUid === m.id && c.estado === "aceptada")) return aviso(`${m.nombre} tiene una carrera en curso: espera que termine (o cancélala en Carreras) antes de eliminarlo.`);
      if (!confirm(`¿Eliminar a ${m.nombre}? Ya no podrá entrar ni saldrá en la app.\n\nSi solo quieres que deje de salir, mejor usa «Desactivar». Ojo: su usuario «${m.usuario}» no se podrá volver a crear.`)) return;
      borrar.disabled = true;
      try {
        // Se borra todo lo suyo de una vez y se liberan las carreras que esperaban solo por él.
        const b = writeBatch(db);
        ["motorizados", "fotos", "ubicaciones", "llamadas"].forEach((c) => b.delete(doc(db, c, m.id)));
        (await getDocs(collection(db, "motorizados", m.id, "opiniones"))).forEach((d) => b.delete(d.ref));
        (await getDocs(collection(db, "documentos", m.id, "fotos"))).forEach((d) => b.delete(d.ref));
        b.delete(doc(db, "documentos", m.id));
        DOCUMENTOS.forEach((d) => b.delete(doc(db, "revisiones", `${m.id}_${d.k}`)));
        reportesPago.filter((r) => r.motoUid === m.id && r.estado === "pendiente")
          .forEach((r) => b.update(doc(db, "reportesPago", r.id), { estado: "rechazado", motivo: "Motorizado eliminado", revisado: serverTimestamp() }));
        carreras.filter((c) => c.estado === "esperando" && c.paraMoto === m.id)
          .forEach((c) => b.update(doc(db, "carreras", c.id), { paraMoto: null, paraMotoNombre: null }));
        await b.commit();
        cerrar();
      } catch (e) { console.error(e); aviso("No se pudo eliminar. ¿Publicaste las reglas nuevas?"); borrar.disabled = false; }
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f));
      const telefono = normalizarTel(v.telefono);
      if (!telefono) return aviso("Teléfono no válido");
      const datos = { nombre: v.nombre.trim(), telefono, moto: v.moto.trim(), placa: v.placa.trim().toUpperCase(), color: String(v.color || "").trim().slice(0, 30) };
      $("button", f).disabled = true;
      try {
        if (m) {
          await updateDoc(doc(db, "motorizados", m.id), datos);
        } else {
          await crearMoto(datos, v.usuario, v.clave);
          aviso("Motorizado creado. Registra su pago en Pagos y actívalo.");
        }
        cerrar();
      } catch (err) {
        console.error(err);
        aviso(err.code === "auth/email-already-in-use" ? "Ese usuario ya existe" : err.message || "No se pudo guardar");
        $("button", f).disabled = false;
      }
    };
  }

  // ---------- Carreras ----------
  const ESTADOS = { esperando: ["alerta", "Esperando"], aceptada: ["", "En curso"], terminada: ["ok", "Terminada"], cancelada: ["mal", "Cancelada"] };
  function vistaCarreras() {
    const hoy = new Date().toDateString();
    const deHoy = carreras.filter((c) => fecha(c.creada)?.toDateString() === hoy);
    $("#vista").innerHTML = `
      <div class="cifras">
        <div class="cifra"><b>${deHoy.length}</b><span>Carreras hoy</span></div>
        <div class="cifra"><b>${deHoy.filter((c) => c.estado === "terminada").length}</b><span>Terminadas hoy</span></div>
        <div class="cifra"><b>${carreras.filter((c) => c.estado === "esperando").length}</b><span>Esperando motorizado</span></div>
      </div>
      <h1 class="titulo">Últimas carreras</h1>
      <div class="lista">${carreras.map((c) => {
        const [cl, tx] = ESTADOS[c.estado] || ["", c.estado];
        const cancel = [...(Array.isArray(c.cancelaciones) ? c.cancelaciones : []).map((x) => `${icono("moto")} ${esc(x.motoNombre)} canceló: ${esc(x.motivo)}`),
          c.cancelacion ? `${c.cancelacion.por === "admin" ? `${icono("escudo")} Admin` : `${icono("usuario")} Cliente`} canceló: ${esc(c.cancelacion.motivo)}` : ""].filter(Boolean);
        return `<article class="tarjeta tocable-carrera" data-ver-carrera="${esc(c.id)}"><div class="info">
          <h3>${c.tipo === "mototaxi" ? `${icono("moto")} Mototaxi` : `${icono("paquete")} Delivery`} · ${usd(c.precio)} · ${esc(c.km)} km <span class="pildora ${cl}">${tx}</span>${c.descuento ? ` <span class="pildora pill-descuento">-50%</span>` : c.codigo ? ` <span class="pildora pill-descuento">${esc(c.codigo.c)} -${c.codigo.pct}%</span>` : ""}</h3>
          <p>${icono("usuario")} ${esc(c.clienteNombre)}${cedulas[c.clienteUid] ? ` · C.I. ${esc(cedulas[c.clienteUid])}` : ""} · ${esc(c.clienteTel)}</p>
          <p>${icono("moto")} ${c.motoNombre && c.motoUid ? esc(c.motoNombre) : c.paraMotoNombre ? `Pedida a ${esc(c.paraMotoNombre)}` : "—"}</p>
          <p>A: ${esc(c.origen?.dir)} ${icono("flecha")} B: ${esc(c.destino?.dir)}${c.paradas?.length ? ` · ${c.paradas.length} parada${c.paradas.length > 1 ? "s" : ""}` : ""}${c.retorno ? " · ida y vuelta" : ""}</p>
          <p>${fechaTexto(c.creada)}</p>
          ${cancel.map((x) => `<p style="color:var(--rojo)">${x}</p>`).join("")}${c.sos ? `<p style="color:var(--rojo)"><b>${icono("alerta")} Hubo SOS</b></p>` : ""}
          <p class="ver-mas">${icono("buscar")} Toca para ver todo</p></div>
          ${c.estado === "esperando" || c.estado === "aceptada" ? `<div class="acciones"><button class="boton peligro" data-cancelar="${esc(c.id)}">Cancelar</button></div>` : ""}
        </article>`;
      }).join("") || `<div class="vacio">${icono("ruta")}Todavía no hay carreras.</div>`}</div>`;
    $$("[data-ver-carrera]").forEach((t) => (t.onclick = (e) => {
      if (e.target.closest("[data-cancelar], a")) return;
      const c = carreras.find((x) => x.id === t.dataset.verCarrera);
      if (c) detalleCarrera(c);
    }));
    $$("[data-cancelar]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); cancelarCarrera(b.dataset.cancelar); }));
  }

  async function cancelarCarrera(id) {
      const motivo = prompt("Motivo de la cancelación:");
      if (motivo === null) return false;
      try {
        // Solo si sigue en curso (pudo terminarse mientras se escribía el motivo); libera al motorizado.
        await runTransaction(db, async (tx) => {
          const ref = doc(db, "carreras", id);
          const d = await tx.get(ref);
          const c = d.data();
          if (!c || !["esperando", "aceptada"].includes(c.estado)) throw new Error("La carrera ya cambió de estado");
          const mRef = c.estado === "aceptada" && c.motoUid ? doc(db, "motorizados", c.motoUid) : null;
          const md = mRef ? await tx.get(mRef) : null;
          tx.update(ref, { estado: "cancelada", cancelacion: { por: "admin", motivo: motivo.trim().slice(0, 200) || "Sin motivo", fecha: new Date() } });
          if (md?.exists()) tx.update(mRef, { enCarrera: false });
        });
        aviso("Carrera cancelada");
        return true;
      } catch (e) { console.error(e); aviso(e.message && !e.code ? e.message : "No se pudo cancelar. Intenta de nuevo."); return false; }
  }

  // ---------- Detalle de una carrera (al tocarla) ----------
  function detalleCarrera(c) {
    const [cl, tx] = ESTADOS[c.estado] || ["", c.estado];
    const tel = (t) => (/^\+58\d{10}$/.test(t || "") ? `0${t.slice(3, 6)}-${t.slice(6)}` : esc(t || "—"));
    const botonesTel = (t, nombre) => /^\+58\d{10}$/.test(t || "") ? `<div class="botones"><a class="boton secundario chico" href="tel:${esc(t)}">${icono("telefono")} Llamar</a>
      <a class="boton verde chico" target="_blank" rel="noopener" href="${esc(enlaceWhatsapp(t, `Hola ${String(nombre || "").split(" ")[0]}, te escribe Whereapp sobre la carrera del ${fechaTexto(c.creada)}.`))}">${icono("chat")} WhatsApp</a></div>` : "";
    const fila = (a, b) => `<div class="fila"><span>${a}</span><b>${b}</b></div>`;
    const cliente = clientes.find((x) => x.id === c.clienteUid);
    const moto = motos.find((x) => x.id === c.motoUid);
    // Línea de tiempo con lo que pasó, en orden.
    const pasos = [
      [c.creada, icono("ruta"), `Pedida${c.ofertaCliente ? " (publicada con su precio)" : c.paraMotoNombre ? ` a ${esc(c.paraMotoNombre)}` : ""}`],
      ...(Array.isArray(c.cancelaciones) ? c.cancelaciones : []).map((x) => [x.fecha, icono("cerrar"), `${esc(x.motoNombre || "Motorizado")} la canceló: ${esc(x.motivo || "")}`]),
      [c.aceptada, icono("check"), `Aceptada por ${esc(c.motoNombre || "—")}${c.contraoferta ? " (contraoferta)" : ""}`],
      [c.llegoEn, icono("campana"), "El motorizado llegó al punto A"],
      [c.recogidoEn, icono("moto"), c.tipo === "mototaxi" ? "Recogió al cliente" : "Buscó el pedido"],
      [c.sos, icono("alerta"), `<span style="color:var(--rojo)">SOS del cliente</span>${c.sosUbic ? ` · <a href="https://maps.google.com/?q=${Number(c.sosUbic.lat)},${Number(c.sosUbic.lng)}" target="_blank" rel="noopener">ver ubicación</a>` : ""}`],
      [c.sosAtendido, icono("escudo"), "SOS atendido"],
      [c.terminada, icono("listo"), "Terminada"],
      [c.cancelacion && (c.cancelacion.fecha || c.creada), icono("cerrar"), c.cancelacion ? `Cancelada por ${c.cancelacion.por === "admin" ? "el administrador" : "el cliente"}: ${esc(c.cancelacion.motivo || "")}` : ""],
    ].filter(([t, , txt]) => t && txt).map(([t, i, txt]) => ({ t: fecha(t === true ? null : t), i, txt })).sort((a, b) => (a.t || 0) - (b.t || 0));
    const duracion = (a, b) => { const x = fecha(a), y = fecha(b); if (!x || !y) return ""; const m = Math.round((y - x) / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
    const resena = resenas.find((r) => r.carreraId === c.id);
    const notaCli = califClientes.find((n) => n.carreraId === c.id);
    const forma = FORMAS_PAGO[c.formaPago] || FORMAS_PAGO.usd;
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<div class="ventana detalle-carrera">
      <div class="chat-cabeza"><h2>${c.tipo === "mototaxi" ? `${icono("moto")} Mototaxi` : `${icono("paquete")} Delivery`} <span class="pildora ${cl}">${tx}</span></h2><button class="quitar" data-cerrar aria-label="Cerrar">${icono("cerrar")}</button></div>
      <p class="nota">${fechaTexto(c.creada)} · N.º ${esc(c.id.slice(0, 6).toUpperCase())}</p>
      <div class="mapa" id="mapa-detalle"></div>
      <a class="boton secundario chico" href="${esc(mapsRuta(c))}" target="_blank" rel="noopener" style="margin-top:8px">${icono("pin")} Abrir ruta en Google Maps</a>
      <h3 class="sub-detalle">${icono("ruta")} Recorrido</h3>
      <div class="caja-detalle">${filasRecorrido(c)}${fila("Distancia", `${esc(c.km)} km`)}${c.nota ? fila("Qué lleva", esc(c.nota)) : ""}
        ${c.negocio ? fila("Negocio", `${esc(c.negocio.nombre)} · ${esc(c.negocio.telefono)}`) + fila("Productos", `${usd(c.totalProductos || 0)} (el cliente se los paga al negocio)`) : ""}</div>
      <h3 class="sub-detalle">${icono("dinero")} Cobro</h3>
      <div class="caja-detalle">${fila("Precio", `${usd(c.precio)}${c.precioBs ? ` · Bs ${Number(c.precioBs).toFixed(2).replace(".", ",")}` : ""}`)}
        ${fila("Forma de pago", esc(forma.c))}${fila("Cobrar", esc(textoCobro(c)))}
        ${c.tasa ? fila("Tasa usada", `Bs ${Number(c.tasa).toFixed(2).replace(".", ",")} por $1`) : ""}
        ${c.ofertaCliente ? fila("Precio del cliente", `${usd(c.precioCliente ?? c.precio)}${c.precioSugerido ? ` (sugerido ${usd(c.precioSugerido)})` : ""}`) : ""}
        ${c.contraoferta ? fila("Contraoferta aceptada", usd(c.precio)) : ""}
        ${c.descuento || c.codigo ? fila("Descuento", esc(textoDescuento(c))) : ""}
        ${(c.recargos || []).map((r) => fila(`Recargo ${esc(r.nombre)}`, `+${usd(r.monto)}`)).join("")}</div>
      <h3 class="sub-detalle">${icono("usuario")} Cliente</h3>
      <div class="caja-detalle">${fila("Nombre", esc(c.clienteNombre))}${fila("Cédula", esc(cliente?.cedula || cedulas[c.clienteUid] || "—"))}${fila("Teléfono", tel(c.clienteTel))}
        ${notaCli ? fila("El motorizado lo calificó", `${estrellasVec(notaCli.estrellas)}${notaCli.comentario ? ` “${esc(notaCli.comentario)}”` : ""}`) : ""}
        ${botonesTel(c.clienteTel, c.clienteNombre)}</div>
      <h3 class="sub-detalle">${icono("moto")} Motorizado</h3>
      <div class="caja-detalle">${c.motoUid ? `${fila("Nombre", esc(c.motoNombre || moto?.nombre || "—"))}${fila("Moto", esc(c.motoMoto || moto?.moto || "—"))}${fila("Placa", `<span class="placa">${esc(c.motoPlaca || moto?.placa || "—")}</span>`)}${fila("Teléfono", tel(c.motoTel || moto?.telefono))}
        ${botonesTel(c.motoTel || moto?.telefono, c.motoNombre)}` : `<p class="nota">${c.paraMotoNombre ? `Pedida a ${esc(c.paraMotoNombre)}; todavía no la acepta.` : "Todavía ningún motorizado la acepta."}</p>`}</div>
      <h3 class="sub-detalle">${icono("reloj")} Qué pasó</h3>
      <div class="caja-detalle linea-tiempo">${pasos.map((p) => `<div class="paso">${p.i}<div><b>${p.txt}</b><small>${p.t ? p.t.toLocaleString("es-VE", { hour: "numeric", minute: "2-digit", day: "numeric", month: "short" }) : ""}</small></div></div>`).join("")}
        ${c.aceptada && c.terminada ? `<p class="nota">Duración desde que la aceptó: ${duracion(c.aceptada, c.terminada)}${c.recogidoEn ? ` · viaje: ${duracion(c.recogidoEn, c.terminada)}` : ""}</p>` : ""}</div>
      ${resena ? `<h3 class="sub-detalle">${icono("estrella")} Calificación del cliente</h3>
      <div class="caja-detalle">${fila("Estrellas", estrellasVec(resena.estrellas, true))}${fila("¿Viaje seguro?", resena.seguro === false ? `<span style="color:var(--rojo)">No</span>` : "Sí")}
        ${resena.comentario ? `<p>“${esc(resena.comentario)}”</p>` : ""}${resena.aprobada ? "" : `<p class="nota">Pendiente de aprobar en Reseñas.</p>`}</div>` : ""}
      <h3 class="sub-detalle">${icono("chat")} Chat</h3>
      <div class="caja-detalle" id="chat-detalle"><button class="boton secundario chico" id="ver-chat">${icono("chat")} Ver mensajes</button></div>
      ${c.estado === "esperando" || c.estado === "aceptada" ? `<button class="boton peligro" id="cancelar-detalle">Cancelar esta carrera</button>` : ""}
      <button class="boton secundario" data-cerrar>Cerrar</button></div>`;
    document.body.append(fondo);
    let quitarVivo = null, mapa = null;
    const cerrar = () => { if (quitarVivo) quitarVivo(); if (mapa) mapa.remove(); fondo.remove(); };
    $$("[data-cerrar]", fondo).forEach((b) => (b.onclick = cerrar));
    fondo.addEventListener("click", (e) => { if (e.target === fondo) cerrar(); });
    // Mapa con la ruta por calles (y la moto en vivo si está en curso).
    setTimeout(() => {
      if (!document.body.contains(fondo)) return;
      mapa = nuevoMapa("mapa-detalle");
      const limites = marcarRecorrido(mapa, c);
      mapa.fitBounds(limites.pad(0.25), { animate: false });
      const pts = [c.origen, ...(c.paradas || []), c.destino, ...(c.retorno ? [c.origen] : [])];
      rutaCalles(pts).then((r) => { if (mapa) window.L.polyline(r.linea, { color: "#1d4ed8", weight: 5, opacity: .8 }).addTo(mapa); }).catch(() => {});
      if (c.estado === "aceptada" && c.motoUid) {
        let marca = null;
        quitarVivo = onSnapshot(doc(db, "ubicaciones", c.motoUid), (d) => {
          const u = d.exists() ? d.data() : moto?.ubicacion;
          if (!mapa || !u || !Number.isFinite(Number(u.lat))) return;
          const ll = [Number(u.lat), Number(u.lng)];
          if (!marca) marca = window.L.marker(ll, { icon: ICONOS.moto, zIndexOffset: 900 }).bindTooltip("Motorizado ahora").addTo(mapa);
          else marca.setLatLng(ll);
        }, () => {});
      }
    }, 60);
    $("#ver-chat", fondo).onclick = async () => {
      const caja = $("#chat-detalle", fondo);
      caja.innerHTML = `<p class="nota">Cargando…</p>`;
      try {
        const s = await getDocs(query(collection(db, "carreras", c.id, "mensajes"), orderBy("fecha"), limit(200)));
        const msgs = s.docs.map((d) => d.data());
        caja.innerHTML = msgs.length ? msgs.map((m) => `<div class="msg-detalle ${m.de === c.clienteUid ? "de-cliente" : "de-moto"}"><b>${esc(m.nombre || (m.de === c.clienteUid ? "Cliente" : "Motorizado"))}</b> ${esc(m.texto)}<small>${fecha(m.fecha) ? fecha(m.fecha).toLocaleTimeString("es-VE", { hour: "numeric", minute: "2-digit" }) : ""}</small></div>`).join("")
          : `<p class="nota">No escribieron nada en el chat.</p>`;
      } catch (e) { console.error(e); caja.innerHTML = `<p class="nota">No se pudo cargar el chat.</p>`; }
    };
    if ($("#cancelar-detalle", fondo)) $("#cancelar-detalle", fondo).onclick = async () => { if (await cancelarCarrera(c.id)) cerrar(); };
  }

  // ---------- Clientes ----------
  const bloqueoDe = (c) => bloqueados[c.id] || (c.telefono && bloqueados[c.telefono]) || (c.cedula && bloqueados[c.cedula]) || null;
  function vistaClientes() {
    const q = filtroClientes.toLowerCase();
    const cuenta = (uid) => carreras.filter((c) => c.clienteUid === uid).length;
    const lista = clientes
      .filter((c) => !q || [c.nombre, c.cedula, c.telefono].join(" ").toLowerCase().includes(q))
      .sort((a, b) => (fecha(b.creado) || 0) - (fecha(a.creado) || 0));
    const a = anuncio || {};
    const textoWa = a.texto || ANUNCIO_PREDETERMINADO;
    const conTel = clientes.filter((c) => /^\+58\d{10}$/.test(c.telefono || ""));
    $("#vista").innerHTML = `
      <form class="caja" id="anuncio"><h2>${icono("descargar")} Anuncio para clientes</h2>
        <p class="nota">Sale arriba en la lista de motorizados para quienes usan Whereapp desde la página web (no a quienes ya tienen la app instalada), con un botón para escribirte por WhatsApp.</p>
        <label class="opcion"><input type="checkbox" name="activo" ${a.activo ? "checked" : ""}><span>Mostrar el anuncio</span></label>
        <label>Mensaje</label><textarea name="texto" maxlength="200" placeholder="${esc(ANUNCIO_PREDETERMINADO)}">${esc(a.texto || "")}</textarea>
        <label>Enlace para descargar la app (opcional)</label><input name="enlace" type="url" placeholder="https://…" value="${esc(a.enlace || "")}">
        <p class="nota">Cuando Whereapp esté en <b>Play Store</b>, pega aquí su enlace (https://play.google.com/store/apps/details?id=com.whereapp.cliente). Sale el botón «Descargar la app».</p>
        <button class="boton">Guardar anuncio</button></form>
      <div class="caja"><h2>${icono("chat")} Avisar por WhatsApp</h2>
        <p class="nota">WhatsApp no deja enviar a todos de una vez desde una página. Puedes: tocar «WhatsApp» en cada cliente (el mensaje ya va escrito), o copiar todos los números y crear una <b>lista de difusión</b> en WhatsApp (solo les llega a quienes te tienen guardado).</p>
        <button class="boton secundario" id="copiar-numeros" ${conTel.length ? "" : "disabled"}>Copiar los ${conTel.length} números</button></div>
      <h1 class="titulo">Clientes (${clientes.length})</h1>
      <input id="filtro-clientes" type="search" placeholder="Buscar por nombre, cédula o teléfono" value="${esc(filtroClientes)}">
      <div class="lista" style="margin-top:12px">${lista.map((c) => {
        const bq = bloqueoDe(c), b = !!bq;
        return `<article class="tarjeta"><div class="info">
          <h3>${esc(c.nombre)} ${b ? `<span class="pildora mal">${icono("bloquear")} Bloqueado</span>` : ""}${c.enApp ? ` <span class="pildora ok">${icono("descargar")} App</span>` : ` <span class="pildora">Página web</span>`}</h3>
          <p>${c.cedula ? `C.I. ${esc(c.cedula)} · ` : ""}${icono("telefono")} ${esc(c.telefono || "—")}</p>
          ${bq && bq.motivo ? `<p class="texto-rojo">${icono("bloquear")} Motivo: ${esc(bq.motivo)}</p>` : ""}
          <p>Desde ${fechaTexto(c.creado)} · ${cuenta(c.id)} carrera${cuenta(c.id) === 1 ? "" : "s"} recientes</p>
          ${notasClientes[c.id] ? `<p><span class="rating">${icono("estrella")} ${(notasClientes[c.id].suma / notasClientes[c.id].cant).toFixed(1)} (${notasClientes[c.id].cant})</span> según los motorizados${notasClientes[c.id].ultimo ? ` · “${esc(notasClientes[c.id].ultimo.comentario)}” — ${esc(notasClientes[c.id].ultimo.motoNombre)}` : ""}</p>` : `<p>Sin calificaciones de motorizados</p>`}</div>
          <div class="acciones">
            <a class="boton secundario" href="tel:${esc(c.telefono)}">${icono("telefono")} Llamar</a>
            ${/^\+58\d{10}$/.test(c.telefono || "") ? `<a class="boton verde" target="_blank" rel="noopener" href="${esc(enlaceWhatsapp(c.telefono, `Hola ${String(c.nombre || "").split(" ")[0]}, te escribe Whereapp. ${textoWa}`))}">${icono("chat")} WhatsApp</a>` : ""}
            <button class="boton ${b ? "verde" : "peligro"}" data-bloquear="${esc(c.id)}">${b ? "Desbloquear" : "Bloquear"}</button></div>
        </article>`;
      }).join("") || `<div class="vacio">${icono("usuario")}${q ? "Nadie coincide con la búsqueda." : "Aún no hay clientes."}</div>`}</div>
      <p class="nota">Bloquear usa su cuenta, su teléfono y su cédula (si la tiene): aunque vuelva a registrarse con el mismo número, no podrá pedir carreras.</p>`;
    $("#anuncio").onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const enlace = String(fd.get("enlace") || "").trim();
      if (enlace && !/^https:\/\//.test(enlace)) return aviso("El enlace debe empezar con https://");
      const bt = $("button", e.target); bt.disabled = true;
      try {
        await setDoc(doc(db, "config", "anuncio"), { activo: fd.get("activo") === "on", texto: String(fd.get("texto") || "").trim().slice(0, 200), enlace, actualizado: serverTimestamp() });
        document.activeElement?.blur();
        aviso("Anuncio guardado. Los clientes lo ven al instante.");
      } catch (err) { console.error(err); aviso("No se pudo guardar el anuncio"); }
      bt.disabled = false;
    };
    $("#copiar-numeros").onclick = async () => {
      // En formato 0412-1234567, uno por línea (fácil de guardar en contactos).
      const lista = conTel.map((c) => `${c.nombre}: 0${c.telefono.slice(3, 6)}-${c.telefono.slice(6)}`).join("\n");
      try { await navigator.clipboard.writeText(lista); aviso(`${conTel.length} números copiados`); }
      catch { prompt("Copia los números:", lista); }
    };
    const f = $("#filtro-clientes");
    f.oninput = () => { filtroClientes = f.value; const pos = f.selectionStart; vistaClientes(); const n = $("#filtro-clientes"); n.focus(); n.setSelectionRange(pos, pos); };
    $$("[data-bloquear]").forEach((b) => (b.onclick = async () => {
      const c = clientes.find((x) => x.id === b.dataset.bloquear);
      if (!c) return;
      const ids = [c.id, c.telefono, c.cedula].filter(Boolean);
      const lote = writeBatch(db);
      if (bloqueoDe(c)) {
        if (!confirm(`¿Desbloquear a ${c.nombre}?`)) return;
        ids.forEach((id) => { if (bloqueados[id]) lote.delete(doc(db, "bloqueados", id)); });
      } else {
        const motivo = prompt(`¿Por qué bloqueas a ${c.nombre}? (lo verá en su app)`, "");
        if (motivo === null) return;
        ids.forEach((id) => lote.set(doc(db, "bloqueados", id), { nombre: c.nombre, uid: c.id, motivo: motivo.trim().slice(0, 120), fecha: serverTimestamp() }));
      }
      await lote.commit().then(() => aviso("Listo"), () => aviso("No se pudo guardar"));
    }));
  }

  // Una sola vez: las reseñas aprobadas antes de existir los perfiles también se publican.
  let yaPublicadas = false;
  async function publicarAprobadasViejas() {
    if (yaPublicadas || !motos.length || !resenas.length) return;
    yaPublicadas = true;
    try { if (localStorage.getItem("whereapp.opiniones.v1")) return; } catch {}
    const lote = writeBatch(db);
    let n = 0;
    resenas.filter((r) => r.aprobada && motos.some((m) => m.id === r.motoUid)).forEach((r) => { lote.set(doc(db, "motorizados", r.motoUid, "opiniones", r.id), opinionPublica(r)); n++; });
    try { if (n) await lote.commit(); localStorage.setItem("whereapp.opiniones.v1", "1"); } catch (e) { console.error(e); yaPublicadas = false; }
  }

  // ---------- Reseñas ----------
  let resenasAbiertas = false;   // las aprobadas van plegadas: son muchas
  function vistaResenas() {
    const lista = (x) => (Array.isArray(x) ? x : []);
    const grave = (r) => (r.seguro === false ? 2 : 0) + (lista(r.malos).length ? 1 : 0);
    const pendientes = resenas.filter((r) => !r.aprobada).sort((a, b) => grave(b) - grave(a)), aprobadas = resenas.filter((r) => r.aprobada);
    const texto = (lista, k) => (lista.find((a) => a.k === k) || { t: k }).t;
    const tarjeta = (r, botones) => `<article class="tarjeta ${r.seguro === false || lista(r.malos).length ? "reporte" : ""}"><div class="info">
      <h3><span class="rating">${[1, 2, 3, 4, 5].map((n) => icono("estrella", n <= r.estrellas ? "" : "apagada")).join("")}</span> para ${esc((motos.find((m) => m.id === r.motoUid) || {}).nombre || r.motoNombre)}</h3>
      ${r.seguro === false ? `<p class="pildora riesgo">${icono("alerta")} El cliente NO se sintió seguro</p>` : r.seguro ? `<p class="pildora seguro">${icono("escudo")} Viaje seguro</p>` : ""}
      ${lista(r.malos).length ? `<div class="etiquetas">${lista(r.malos).map((k) => `<span class="pildora riesgo">${icono("alerta")} ${esc(texto(ASPECTOS.malos, k))}</span>`).join("")}</div>` : ""}
      ${lista(r.buenos).length ? `<div class="etiquetas">${lista(r.buenos).map((k) => `<span class="pildora insignia">${icono("check")} ${esc(texto(ASPECTOS.buenos, k))}</span>`).join("")}</div>` : ""}
      ${r.comentario ? `<p>“${esc(r.comentario)}”</p>` : `<p><i>Sin comentario</i></p>`}
      <p>De ${esc(r.clienteNombre)} · ${fechaTexto(r.fecha)}</p></div>${botones}</article>`;
    $("#vista").innerHTML = `
      <h1 class="titulo">Por aprobar (${pendientes.length})</h1>
      <p class="nota">Las estrellas y lo de seguridad cuentan para el motorizado solo cuando apruebas la reseña. Los reportes de seguridad salen en rojo.</p>
      <div class="lista compacta">${pendientes.map((r) => tarjeta(r, `<div class="acciones">
        <button class="boton verde" data-aprobar="${esc(r.id)}">Aprobar</button><button class="boton peligro" data-rechazar="${esc(r.id)}">Rechazar</button></div>`)).join("")
        || `<div class="vacio">${icono("estrella")}No hay reseñas pendientes.</div>`}</div>
      <details class="caja plegable" ${resenasAbiertas ? "open" : ""} id="aprobadas"><summary>${icono("estrella")} Aprobadas (${aprobadas.length})</summary>
        <div class="lista compacta">${aprobadas.map((r) => tarjeta(r, "")).join("") || `<p class="nota">Ninguna todavía.</p>`}</div></details>`;
    $("#aprobadas").addEventListener("toggle", (e) => { resenasAbiertas = e.target.open; });
    $$("[data-aprobar]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      const id = b.dataset.aprobar;
      try {
        // En una transacción: si ya estaba aprobada (doble toque u otro teléfono), no suma dos veces.
        await runTransaction(db, async (tx) => {
          const ref = doc(db, "resenas", id);
          const d = await tx.get(ref);
          if (!d.exists() || d.data().aprobada) throw new Error("ya");
          const r = { id, ...d.data() };
          const mRef = doc(db, "motorizados", r.motoUid);
          const m = await tx.get(mRef);
          tx.update(ref, { aprobada: true });
          if (m.exists()) {
            const estrellasOk = Math.min(5, Math.max(1, Math.round(Number(r.estrellas) || 0)));
            const cambios = { ratingSum: increment(estrellasOk), ratingCount: increment(1) };
            if (typeof r.seguro === "boolean") { cambios.seguroN = increment(1); if (r.seguro) cambios.seguroSi = increment(1); }
            const validos = (lista, k) => lista.some((a) => a.k === k);
            (Array.isArray(r.buenos) ? r.buenos : []).filter((k) => validos(ASPECTOS.buenos, k)).forEach((k) => { cambios[`buenos.${k}`] = increment(1); });
            (Array.isArray(r.malos) ? r.malos : []).filter((k) => validos(ASPECTOS.malos, k)).forEach((k) => { cambios[`malos.${k}`] = increment(1); });
            tx.update(mRef, cambios);
            // Copia pública para el perfil del motorizado.
            tx.set(doc(db, "motorizados", r.motoUid, "opiniones", r.id), opinionPublica(r));
          }
        });
      } catch (e) { if (e.message !== "ya") { console.error(e); aviso("No se pudo aprobar. Intenta de nuevo."); b.disabled = false; } }
    }));
    $$("[data-rechazar]").forEach((b) => (b.onclick = async () => {
      if (!confirm("¿Rechazar y borrar esta reseña?")) return;
      try {
        await runTransaction(db, async (tx) => {
          const ref = doc(db, "resenas", b.dataset.rechazar);
          const d = await tx.get(ref);
          if (!d.exists()) return;
          if (d.data().aprobada === true) throw new Error("Esa reseña ya fue aprobada");
          tx.delete(ref);
        });
      } catch (e) { console.error(e); aviso(e.message && !e.code ? e.message : "No se pudo rechazar. Intenta de nuevo."); }
    }));
  }

  // ---------- Tarifas ----------
  function vistaTarifas() {
    const t = tarifas;
    $("#vista").innerHTML = `<form id="tarifas">
      <div class="caja"><h2>${icono("dinero")} Tasa del dólar</h2>
        <label>Bolívares por cada $1 (ej. tasa BCV del día)</label><input name="tasa" type="number" step="0.01" min="0" value="${t.tasa || ""}" placeholder="Ej.: 36.50">
        <p class="nota">${t.tasa ? `Actualizada el ${fechaTexto(t.tasaFecha)} · Con esta tasa la app muestra los precios en Bs.` : "Escríbela para que los clientes puedan pagar en Bs y Pago móvil."} Actualízala cada día.</p></div>
      <div class="caja"><h2>${icono("telefono")} Tu pago móvil (para cobrar la cuota)</h2>
        <p class="nota">Los motorizados lo ven en su app para pagarte la quincena y reportar el pago.</p>
        <label>Banco</label><input name="cobroBanco" value="${esc((t.cobro || {}).banco || "")}" placeholder="Ej.: Banesco">
        <div class="dos"><div><label>Teléfono</label><input name="cobroTel" value="${esc((t.cobro || {}).telefono || "")}" placeholder="0414-1234567"></div>
        <div><label>Cédula</label><input name="cobroCed" value="${esc((t.cobro || {}).cedula || "")}" placeholder="V-12345678"></div></div></div>
      <h1 class="titulo">Tarifas por kilómetro</h1>
      <p class="nota">Precio = base + (precio por km × kilómetros). El cliente lo ve calculado en el mapa.</p>
      <div class="caja"><h2>${icono("paquete")} Envío de Mercado y Comida rápida</h2><div class="dos">
        <div><label>Base ($)</label><input name="db" type="number" step="0.01" min="0" value="${t.delivery.base}"></div>
        <div><label>Por km ($)</label><input name="dk" type="number" step="0.01" min="0" value="${t.delivery.porKm}"></div></div></div>
      <div class="caja"><h2>${icono("moto")} Mototaxi</h2><div class="dos">
        <div><label>Base ($)</label><input name="mb" type="number" step="0.01" min="0" value="${t.mototaxi.base}"></div>
        <div><label>Por km ($)</label><input name="mk" type="number" step="0.01" min="0" value="${t.mototaxi.porKm}"></div></div></div>
      <div class="caja"><h2>${icono("tarjeta")} Cuota de motorizados</h2><div class="dos">
        <div><label>Monto ($)</label><input name="cuota" type="number" step="0.01" min="0" value="${t.cuota}"></div>
        <div><label>Cada cuántos días</label><input name="dias" type="number" step="1" min="1" value="${t.diasCuota}"></div></div></div>
      <div class="caja"><h2>${icono("luna")} Recargo nocturno</h2>
        <label class="opcion"><input type="checkbox" name="nocheActiva" ${t.nocturna.activa ? "checked" : ""}><span>Cobrar recargo de noche</span></label>
        <div class="dos"><div><label>Desde</label><input name="nocheDesde" type="time" value="${esc(t.nocturna.desde)}"></div>
        <div><label>Hasta</label><input name="nocheHasta" type="time" value="${esc(t.nocturna.hasta)}"></div></div>
        <label>Monto extra ($)</label><input name="nocheExtra" type="number" step="0.01" min="0" value="${t.nocturna.extra}"></div>
      <div class="caja"><h2>${icono("dinero")} Descuento del 50%</h2>
        <label class="opcion"><input type="checkbox" name="descuentoActiva" ${t.descuento.activa ? "checked" : ""}><span>Activar 50% de descuento en todas las carreras</span></label>
        <label>Motivo (lo ven los clientes y los motorizados)</label><input name="descuentoMotivo" maxlength="80" value="${esc(t.descuento.motivo || "")}" placeholder="Ej.: Inicio de clases, Día del niño…">
        <p class="nota">Los clientes ven el precio a la mitad y el motivo. El motorizado ve "50% de descuento" y el motivo antes de aceptar, y cobra la mitad. Apágalo cuando termine la promoción.</p></div>
      <div class="caja"><h2>${icono("lluvia")} Recargo por lluvia</h2>
        <label class="opcion"><input type="checkbox" name="lluviaActiva" ${t.lluvia.activa ? "checked" : ""}><span>Está lloviendo: cobrar recargo ahora</span></label>
        <label>Monto extra ($)</label><input name="lluviaExtra" type="number" step="0.01" min="0" value="${t.lluvia.extra}">
        <p class="nota">Apágalo cuando pare de llover. Los clientes lo ven al instante en el precio.</p></div>
      ${recargos(t).length ? `<p class="pildora alerta">Ahora se está cobrando: ${recargos(t).map((x) => `${x.nombre} +${usd(x.monto)}`).join(" y ")}</p>` : ""}
      <button class="boton">Guardar tarifas</button></form>
      <div class="caja" id="caja-codigos"><h2>${icono("dinero")} Códigos de promoción</h2>
        <p class="nota">Crea un código (ej. <b>MOJAN10</b>) con un % de descuento y fecha de vencimiento. El cliente lo escribe al pedir. No se junta con el 50%: se usa el que sea mejor.</p>
        <form id="nuevo-codigo" class="fila-codigo-admin">
          <input name="c" maxlength="20" required placeholder="CÓDIGO" autocapitalize="characters">
          <input name="pct" type="number" min="1" max="90" step="1" required placeholder="% (1-90)">
          <input name="vence" type="date" required>
          <button class="boton chico">Crear</button></form>
        <div id="lista-codigos"><p class="nota">Cargando…</p></div></div>`;
    pintarCodigos();
    $("#nuevo-codigo").onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const c = String(f.get("c")).toUpperCase().replace(/[^A-Z0-9]/g, "");
      const pct = Math.round(Number(f.get("pct")));
      const vence = new Date(f.get("vence") + "T23:59:59");
      if (c.length < 3) return aviso("El código debe tener al menos 3 letras o números (sin espacios)");
      if (!(pct >= 1 && pct <= 90)) return aviso("El descuento va de 1% a 90%");
      if (!(vence > new Date())) return aviso("La fecha de vencimiento ya pasó");
      try {
        if ((await getDoc(doc(db, "codigos", c))).exists() && !confirm(`El código ${c} ya existe. ¿Reemplazarlo?`)) return;
        await setDoc(doc(db, "codigos", c), { pct, vence: Timestamp.fromDate(vence), activo: true, creado: serverTimestamp() });
        e.target.reset(); aviso(`Código ${c} creado: ${pct}% hasta el ${vence.toLocaleDateString("es-VE")}`); pintarCodigos();
      } catch (err) { console.error(err); aviso("No se pudo crear. ¿Publicaste las reglas nuevas?"); }
    };
    $("#tarifas").onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const num = (k) => Number(fd.get(k)) || 0;
      const nuevas = {
        delivery: { base: num("db"), porKm: num("dk") }, mototaxi: { base: num("mb"), porKm: num("mk") }, cuota: num("cuota"), diasCuota: num("dias") || 15,
        nocturna: { activa: fd.get("nocheActiva") === "on", desde: fd.get("nocheDesde") || "20:00", hasta: fd.get("nocheHasta") || "05:00", extra: num("nocheExtra") },
        lluvia: { activa: fd.get("lluviaActiva") === "on", extra: num("lluviaExtra") },
        descuento: { activa: fd.get("descuentoActiva") === "on", motivo: String(fd.get("descuentoMotivo") || "").trim().slice(0, 80) },
        tasa: num("tasa"),
        cobro: { banco: String(fd.get("cobroBanco") || "").trim(), telefono: String(fd.get("cobroTel") || "").trim(), cedula: String(fd.get("cobroCed") || "").trim() },
        tasaFecha: new Date(),   // al guardar, la tasa queda confirmada para hoy (aunque sea el mismo número)
      };
      if (nuevas.descuento.activa && !nuevas.descuento.motivo) return aviso("Escribe el motivo del descuento");
      const bt = $("button", e.target); bt.disabled = true;
      try {
        await setDoc(doc(db, "config", "general"), nuevas);
        tarifas = nuevas;
        document.activeElement?.blur();
        aviso("Tarifas guardadas");
        ir(ruta, true);
      } catch (err) { console.error(err); aviso("No se pudieron guardar las tarifas. Revisa la conexión."); bt.disabled = false; }
    };
  }

  async function pintarCodigos() {
    const caja = $("#lista-codigos");
    if (!caja) return;
    let lista = [];
    try { lista = (await getDocs(collection(db, "codigos"))).docs.map((d) => ({ id: d.id, ...d.data() })); }
    catch (e) { console.error(e); caja.innerHTML = `<p class="nota">No se pudieron leer. ¿Publicaste las reglas nuevas?</p>`; return; }
    if (!$("#lista-codigos")) return;
    lista.sort((a, b) => (fecha(b.vence) || 0) - (fecha(a.vence) || 0));
    caja.innerHTML = lista.length ? lista.map((x) => {
      const vencido = !(fecha(x.vence) > new Date());
      return `<div class="fila-codigo-item"><b>${esc(x.id)}</b><span>${x.pct}% · hasta ${fecha(x.vence) ? fecha(x.vence).toLocaleDateString("es-VE") : "—"}</span>
        <span class="pildora ${vencido ? "mal" : x.activo ? "ok" : ""}">${vencido ? "Vencido" : x.activo ? "Activo" : "Pausado"}</span>
        <button class="boton secundario chico" data-pausar-codigo="${esc(x.id)}" ${vencido ? "disabled" : ""}>${x.activo ? "Pausar" : "Activar"}</button>
        <button class="quitar" data-borrar-codigo="${esc(x.id)}" aria-label="Borrar">${icono("basura")}</button></div>`;
    }).join("") : `<p class="nota">Todavía no hay códigos.</p>`;
    $$("[data-pausar-codigo]", caja).forEach((b) => (b.onclick = async () => {
      const x = lista.find((y) => y.id === b.dataset.pausarCodigo);
      await updateDoc(doc(db, "codigos", x.id), { activo: !x.activo }).catch(() => aviso("No se pudo cambiar"));
      pintarCodigos();
    }));
    $$("[data-borrar-codigo]", caja).forEach((b) => (b.onclick = async () => {
      if (!confirm(`¿Borrar el código ${b.dataset.borrarCodigo}?`)) return;
      await deleteDoc(doc(db, "codigos", b.dataset.borrarCodigo)).catch(() => aviso("No se pudo borrar"));
      pintarCodigos();
    }));
  }

  // ---------- Reportes de los últimos 30 días ----------
  let reporte30 = null;   // { t: cuándo se cargó, lista }
  async function cargarReportes(forzar = false) {
    const caja = $("#reportes");
    if (!caja) return;
    if (!reporte30 || forzar || Date.now() - reporte30.t > 5 * 60000) {
      caja.innerHTML = `<p class="nota">Cargando reportes…</p>`;
      try {
        const desde = Timestamp.fromDate(new Date(Date.now() - 30 * DIA));
        const s = await getDocs(query(collection(db, "carreras"), where("creada", ">=", desde), orderBy("creada", "desc"), limit(3000)));
        reporte30 = { t: Date.now(), lista: s.docs.map((d) => ({ id: d.id, ...d.data() })) };
      } catch (e) { console.error(e); if ($("#reportes")) $("#reportes").innerHTML = `<p class="nota">No se pudieron cargar los reportes.</p>`; return; }
    }
    if (!$("#reportes")) return;
    $("#reportes").innerHTML = htmlReportes(reporte30.lista);
    if ($("#actualizar-reportes")) $("#actualizar-reportes").onclick = () => cargarReportes(true);
  }
  function htmlReportes(lista) {
    const dia = (c) => { const f = fecha(c.creada); return f ? f.toLocaleDateString("en-CA", { timeZone: "America/Caracas" }) : null; };
    const hora = (c) => { const f = fecha(c.creada); return f ? Number(f.toLocaleString("en-US", { timeZone: "America/Caracas", hour: "numeric", hour12: false })) % 24 : null; };
    const term = lista.filter((c) => c.estado === "terminada"), canc = lista.filter((c) => c.estado === "cancelada");
    // Viajes por día (30 días): terminados y cancelados.
    const dias = [...Array(30)].map((_, k) => new Date(Date.now() - (29 - k) * DIA).toLocaleDateString("en-CA", { timeZone: "America/Caracas" }));
    const porDia = Object.fromEntries(dias.map((d) => [d, { t: 0, c: 0 }]));
    lista.forEach((c) => { const d = porDia[dia(c)]; if (!d) return; if (c.estado === "terminada") d.t++; else if (c.estado === "cancelada") d.c++; });
    const maxDia = Math.max(1, ...dias.map((d) => porDia[d].t + porDia[d].c));
    // Horas pico: a qué hora piden más.
    const porHora = Array(24).fill(0);
    lista.forEach((c) => { const h = hora(c); if (h != null) porHora[h]++; });
    const maxHora = Math.max(1, ...porHora);
    const pico = porHora.indexOf(Math.max(...porHora));
    // Top motorizados.
    const top = {};
    term.forEach((c) => { if (!c.motoUid) return; const x = (top[c.motoUid] ??= { nombre: c.motoNombre || "—", n: 0, dinero: 0 }); x.n++; x.dinero += Number(c.precio) || 0; });
    const topLista = Object.entries(top).map(([id, x]) => ({ ...x, m: motos.find((m) => m.id === id) })).sort((a, b) => b.n - a.n).slice(0, 10);
    // Cancelaciones: quién cancela y por qué (también las de motorizados que la soltaron y volvió a esperar).
    const motivos = {}, porCliente = {}, porMoto = {};
    canc.forEach((c) => {
      const x = c.cancelacion || {};
      const m = String(x.motivo || "Sin motivo").split(":")[0];
      motivos[m] = (motivos[m] || 0) + 1;
      if (x.por === "cliente") { const k = (porCliente[c.clienteUid] ??= { nombre: c.clienteNombre, n: 0 }); k.n++; }
    });
    lista.forEach((c) => (c.cancelaciones || []).forEach((x) => {
      if (x.por !== "motorizado") return;
      const k = (porMoto[x.motoUid] ??= { nombre: x.motoNombre, n: 0 }); k.n++;
      const m = "Motorizado: " + String(x.motivo || "Sin motivo").split(":")[0];
      motivos[m] = (motivos[m] || 0) + 1;
    }));
    const filas = (o) => Object.values(o).sort((a, b) => b.n - a.n).slice(0, 5);
    const totalDinero = term.reduce((s, c) => s + (Number(c.precio) || 0), 0);
    const hh = (h) => `${((h + 11) % 12) + 1}${h < 12 ? "am" : "pm"}`;
    return `
      <div class="cifras">
        <div class="cifra"><b>${lista.length}</b><span>Pedidos (30 días)</span></div>
        <div class="cifra"><b>${term.length}</b><span>Terminados</span></div>
        <div class="cifra"><b>${canc.length}</b><span>Cancelados (${lista.length ? Math.round((canc.length / lista.length) * 100) : 0}%)</span></div>
        <div class="cifra"><b>${usd(totalDinero)}</b><span>Movido por los motorizados</span></div>
      </div>
      <div class="caja"><h2>${icono("grafica")} Viajes por día</h2>
        <div class="barras-dias">${dias.map((d) => `<div class="col" title="${d}: ${porDia[d].t} terminados, ${porDia[d].c} cancelados">
          <i class="b-canc" style="height:${(porDia[d].c / maxDia) * 100}%"></i><i class="b-term" style="height:${(porDia[d].t / maxDia) * 100}%"></i></div>`).join("")}</div>
        <div class="eje"><span>${dias[0].slice(5).split("-").reverse().join("/")}</span><span>Hoy</span></div>
        <div class="leyenda"><span><i style="background:var(--marca)"></i>Terminados</span><span><i style="background:#f87171"></i>Cancelados</span></div></div>
      <div class="caja"><h2>${icono("reloj")} Horas pico</h2>
        <p class="nota">${lista.length ? `La hora con más pedidos es de <b>${hh(pico)} a ${hh((pico + 1) % 24)}</b>. Ten más motorizados de turno a esa hora.` : "Todavía no hay pedidos."}</p>
        <div class="barras-horas">${porHora.map((n, h) => `<div class="col ${h === pico && n ? "pico" : ""}" title="${hh(h)}: ${n}"><i style="height:${(n / maxHora) * 100}%"></i><small>${h % 3 === 0 ? hh(h) : ""}</small></div>`).join("")}</div></div>
      <div class="caja"><h2>${icono("estrella")} Top motorizados</h2>
        <table class="tabla"><tr><th>Motorizado</th><th class="num">Carreras</th><th class="num">Cobrado</th><th class="num">Nota</th></tr>
        ${topLista.map((x) => `<tr><td>${esc(x.nombre)}</td><td class="num">${x.n}</td><td class="num">${usd(x.dinero)}</td><td class="num">${x.m && x.m.ratingCount ? (x.m.ratingSum / x.m.ratingCount).toFixed(1) : "—"}</td></tr>`).join("") || `<tr><td colspan="4">Sin carreras terminadas</td></tr>`}</table></div>
      <div class="caja"><h2>${icono("alerta")} Cancelaciones</h2>
        <table class="tabla"><tr><th>Motivo</th><th class="num">Veces</th></tr>
        ${Object.entries(motivos).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([m, n]) => `<tr><td>${esc(m)}</td><td class="num">${n}</td></tr>`).join("") || `<tr><td colspan="2">Sin cancelaciones</td></tr>`}</table>
        ${filas(porCliente).length ? `<p class="nota"><b>Clientes que más cancelan:</b> ${filas(porCliente).map((x) => `${esc(x.nombre)} (${x.n})`).join(" · ")}</p>` : ""}
        ${filas(porMoto).length ? `<p class="nota"><b>Motorizados que más sueltan carreras:</b> ${filas(porMoto).map((x) => `${esc(x.nombre)} (${x.n})`).join(" · ")}</p>` : ""}</div>
      <button class="boton secundario chico" id="actualizar-reportes">${icono("deshacer")} Actualizar reportes</button>`;
  }

  // ---------- Antes del lanzamiento: borrar los datos de prueba de una vez ----------
  // Se quedan: motorizados, negocios, productos, tarifas, lugares, códigos y publicidad.
  const LIMPIEZA = [
    { k: "carreras", t: "Carreras, chats, ofertas y PIN", sub: ["mensajes", "ofertas", "privado"], tambien: ["resenas", "calificacionesClientes"] },
    { k: "clientes", t: "Clientes (pasajeros) registrados" },
    { k: "pagos", t: "Pagos y reportes de cuota", tambien: ["reportesPago"] },
    { k: "stats", t: "Números: visitas, llamadas y toques" },
  ];
  function cajaLimpiar(cont) {
    const caja = document.createElement("div");
    caja.className = "caja limpiar-pruebas";
    caja.innerHTML = `<h2>${icono("basura")} Borrar datos de prueba</h2>
      <p class="nota">Úsalo <b>una sola vez antes del lanzamiento</b>, para empezar en cero. Se quedan los motorizados, negocios, productos, tarifas, lugares, códigos y publicidad. <b>No se puede deshacer.</b></p>
      ${LIMPIEZA.map((x) => `<label class="opcion"><input type="checkbox" data-limpiar="${x.k}" checked><span>${esc(x.t)}</span></label>`).join("")}
      <button class="boton peligro" id="limpiar">Borrar lo marcado</button><p class="nota" id="limpiar-estado"></p>`;
    cont.append(caja);
    $("#limpiar", caja).onclick = async () => {
      const elegidos = LIMPIEZA.filter((x) => $(`[data-limpiar=${x.k}]`, caja).checked);
      if (!elegidos.length) return aviso("Marca lo que quieres borrar");
      if (carreras.some((c) => c.estado === "aceptada")) return aviso("Hay una carrera en curso: espera que termine antes de borrar.");
      const ok = prompt(`Se borrará: ${elegidos.map((x) => x.t.toLowerCase()).join(", ")}.\n\nEscribe BORRAR para confirmar.`);
      if (String(ok || "").trim().toUpperCase() !== "BORRAR") return aviso("No se borró nada");
      const bt = $("#limpiar", caja), estado = $("#limpiar-estado", caja); bt.disabled = true;
      let total = 0;
      // Borra en lotes de 400 (Firestore acepta hasta 500 por lote).
      const borrarTodo = async (refs) => { for (let i = 0; i < refs.length; i += 400) { const b = writeBatch(db); refs.slice(i, i + 400).forEach((r) => b.delete(r)); await b.commit(); total += Math.min(400, refs.length - i); estado.textContent = `Borrando… ${total}`; } };
      const docsDe = async (ruta) => (await getDocs(collection(db, ...ruta))).docs.map((d) => d.ref);
      try {
        for (const x of elegidos) {
          if (x.k === "stats") {
            await borrarTodo([...(await docsDe(["llamadas"])), doc(db, "stats", "visitas"), doc(db, "stats", "publicidad")]);
            continue;
          }
          const refs = await docsDe([x.k]);
          if (x.sub) for (const r of refs) for (const s of x.sub) await borrarTodo(await docsDe([x.k, r.id, s]));
          await borrarTodo(refs);
          for (const otra of x.tambien || []) await borrarTodo(await docsDe([otra]));
          // Sin carreras, ningún motorizado queda "en carrera" ni con su posición en vivo.
          if (x.k === "carreras") {
            const b = writeBatch(db);
            motos.forEach((m) => { b.update(doc(db, "motorizados", m.id), { enCarrera: false }); b.delete(doc(db, "ubicaciones", m.id)); });
            await b.commit();
          }
        }
        estado.textContent = `Listo: se borraron ${total} registros.`;
        aviso("Datos de prueba borrados");
      } catch (e) { console.error(e); estado.textContent = ""; aviso("No se pudo borrar todo. ¿Publicaste las reglas nuevas?"); }
      bt.disabled = false;
    };
  }

  // Pestaña "Más": tarifas y números.
  // Comida y mercado apagados por ahora (los datos se guardan). Poner true para volver a mostrarlos.
  const TIENDA = false;
  let subMas = "tarifas";
  function vistaMas() {
    if (mapaLugares) { mapaLugares.remove(); mapaLugares = null; }
    if (!TIENDA && subMas === "negocios") subMas = "tarifas";
    const subs = ["tarifas", "stats", "lugares", "publicidad", ...(TIENDA ? ["negocios"] : [])];
    $("#vista").innerHTML = `<div class="segmento ${TIENDA ? "cinco" : "cuatro"}" id="sub-mas" data-pos="${subs.indexOf(subMas)}">
      <button data-s="tarifas" class="${subMas === "tarifas" ? "activo" : ""}">${icono("dolar")} Tarifas</button>
      <button data-s="stats" class="${subMas === "stats" ? "activo" : ""}">${icono("grafica")} Números</button>
      <button data-s="lugares" class="${subMas === "lugares" ? "activo" : ""}">${icono("pin")} Lugares</button>
      <button data-s="publicidad" class="${subMas === "publicidad" ? "activo" : ""}">${icono("megafono")} Publicidad</button>
      ${TIENDA ? `<button data-s="negocios" class="${subMas === "negocios" ? "activo" : ""}">${icono("carrito")} Negocios</button>` : ""}</div><div id="sub-vista"></div>`;
    const vista = $("#vista");
    // Las vistas escriben en #vista: se les presta un contenedor y luego se pone debajo del selector.
    const real = vista.id;
    const cont = $("#sub-vista");
    vista.id = ""; cont.id = "vista";
    ({ tarifas: vistaTarifas, stats: vistaStats, lugares: vistaLugares, publicidad: vistaPublicidad, negocios: vistaNegocios })[subMas]();
    if (subMas === "stats") cajaLimpiar(cont);
    cont.id = "sub-vista"; vista.id = real;
    $$("#sub-mas button").forEach((b) => (b.onclick = () => { subMas = b.dataset.s; vistaMas(); }));
  }

  // ---------- Negocios: "Mercado a tu casa" y "Comida rápida" ----------
  // El admin carga cada negocio (nombre, tipo, RIF, teléfono, ubicación y foto) y sus productos (foto, nombre y precio).
  function vistaNegocios() {
    const cuantos = (id) => productos.filter((p) => p.negocioId === id).length;
    $("#vista").innerHTML = `
      <h1 class="titulo">${icono("carrito")} Negocios</h1>
      <p class="nota">Los clientes ven los de <b>mercado</b> en «Mercado a tu casa» y los productos de <b>comida</b> en «Comida rápida». Piden, un motorizado retira en el negocio y se lo lleva. El cliente le paga los productos al negocio y al motorizado solo el envío.</p>
      <button class="boton" id="nuevo-negocio">${icono("mas")} Agregar negocio</button>
      <div class="lista" style="margin-top:14px">${negocios.length ? negocios.map((n) => `
        <article class="tarjeta">
          <div class="logo-negocio">${n.foto ? `<img src="${esc(n.foto)}" alt="">` : icono(TIPOS_NEGOCIO[n.tipo]?.icono || "carrito")}</div>
          <div class="info"><h3>${esc(n.nombre)} <span class="pildora">${esc(TIPOS_NEGOCIO[n.tipo]?.corto || n.tipo)}</span>${n.activo === false ? ` <span class="pildora mal">Pausado</span>` : ""}</h3>
            <p>${icono("pin")} ${esc(n.dir || "Sin dirección")}${n.ubicacion ? "" : ` · <b class="texto-rojo">sin ubicación en el mapa</b>`}</p>
            <p>${n.rif ? `RIF ${esc(n.rif)} · ` : ""}${icono("telefono")} ${esc(n.telefono || "—")}</p>
            <p><b>${cuantos(n.id)}</b> producto${cuantos(n.id) === 1 ? "" : "s"}</p></div>
          <div class="acciones">
            <button class="boton" data-productos="${n.id}">${icono("carrito")} Productos</button>
            <button class="boton secundario" data-editar-negocio="${n.id}">Editar</button>
            <button class="boton secundario" data-pausar="${n.id}">${n.activo === false ? "Activar" : "Pausar"}</button>
            <button class="boton secundario peligro" data-borrar-negocio="${n.id}">${icono("basura")}</button></div>
        </article>`).join("") : `<div class="vacio">${icono("carrito")}Todavía no hay negocios. Agrega el primero.</div>`}</div>`;
    $("#nuevo-negocio").onclick = () => editarNegocio(null);
    $$("[data-editar-negocio]").forEach((b) => (b.onclick = () => editarNegocio(negocios.find((n) => n.id === b.dataset.editarNegocio))));
    $$("[data-productos]").forEach((b) => (b.onclick = () => verProductos(negocios.find((n) => n.id === b.dataset.productos))));
    $$("[data-pausar]").forEach((b) => (b.onclick = async () => {
      const n = negocios.find((x) => x.id === b.dataset.pausar);
      const activo = n.activo === false;
      const lote = writeBatch(db);
      lote.update(doc(db, "negocios", n.id), { activo });
      // Los productos llevan copia del estado del negocio: así los clientes solo ven los de negocios activos.
      productos.filter((p) => p.negocioId === n.id).forEach((p) => lote.update(doc(db, "productos", p.id), { negocioActivo: activo }));
      await lote.commit().then(() => aviso(activo ? "Negocio activado" : "Negocio pausado: los clientes ya no lo ven"), () => aviso("No se pudo cambiar. ¿Publicaste las reglas nuevas?"));
    }));
    $$("[data-borrar-negocio]").forEach((b) => (b.onclick = async () => {
      const n = negocios.find((x) => x.id === b.dataset.borrarNegocio);
      if (!confirm(`¿Borrar «${n.nombre}» y todos sus productos?`)) return;
      const lote = writeBatch(db);
      productos.filter((p) => p.negocioId === n.id).forEach((p) => lote.delete(doc(db, "productos", p.id)));
      lote.delete(doc(db, "negocios", n.id));
      await lote.commit().then(() => aviso("Negocio borrado"), () => aviso("No se pudo borrar"));
    }));
  }

  function editarNegocio(n) {
    let foto = n?.foto || null, ubic = n?.ubicacion || null;
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<form class="ventana"><h2>${n ? "Editar negocio" : "Nuevo negocio"}</h2>
      <label>Nombre<input name="nombre" maxlength="50" required value="${esc(n?.nombre || "")}" placeholder="Ej.: Pizzería El Moján"></label>
      <label>¿Qué vende?<select name="tipo">${Object.entries(TIPOS_NEGOCIO).map(([k, t]) => `<option value="${k}" ${n?.tipo === k ? "selected" : ""}>${esc(t.t)}</option>`).join("")}</select></label>
      <label>RIF<input name="rif" maxlength="20" value="${esc(n?.rif || "")}" placeholder="Ej.: J-12345678-9"></label>
      <label>Teléfono / WhatsApp<input name="telefono" maxlength="20" inputmode="tel" required value="${esc(n?.telefono || "")}" placeholder="0414-1234567"></label>
      <label>Dirección<input name="dir" maxlength="120" required value="${esc(n?.dir || "")}" placeholder="Ej.: Calle principal, frente a la plaza"></label>
      <label>Ubicación (toca el mapa donde está el negocio)</label>
      <div class="mapa" id="mapa-negocio" style="height:220px"></div>
      <label>Foto o logo</label>
      <div class="foto-negocio-fila"><div class="logo-negocio grande" id="vista-foto">${foto ? `<img src="${esc(foto)}" alt="">` : icono("carrito")}</div>
        <label class="boton secundario">${icono("descargar")} Elegir foto<input type="file" accept="image/*" id="foto-negocio" hidden></label></div>
      <fieldset class="caja-pm"><legend>${icono("telefono")} Pago móvil del negocio (opcional)</legend>
        <p class="nota">El cliente lo ve con botones para copiar y paga los productos directo al negocio.</p>
        <label>Banco<input name="pmBanco" maxlength="60" value="${esc(n?.pagoMovil?.banco || "")}" placeholder="Ej.: Banesco"></label>
        <div class="dos"><div><label>Teléfono<input name="pmTel" maxlength="20" inputmode="tel" value="${esc(n?.pagoMovil?.telefono || "")}" placeholder="0414-1234567"></label></div>
        <div><label>Cédula o RIF<input name="pmCed" maxlength="20" value="${esc(n?.pagoMovil?.cedula || "")}" placeholder="V-12345678"></label></div></div></fieldset>
      <label class="opcion"><input type="checkbox" name="activo" ${n?.activo === false ? "" : "checked"}><span>Visible para los clientes</span></label>
      <button class="boton">Guardar</button>
      <button class="boton secundario" type="button" data-no>Cancelar</button></form>`;
    document.body.append(fondo);
    const m = nuevoMapa("mapa-negocio", "libre");
    m.setView(ubic ? [ubic.lat, ubic.lng] : CENTRO, ubic ? 17 : 15, { animate: false });
    let marca = ubic ? window.L.marker([ubic.lat, ubic.lng]).addTo(m) : null;
    m.on("click", (e) => { ubic = { lat: e.latlng.lat, lng: e.latlng.lng }; if (marca) marca.setLatLng(e.latlng); else marca = window.L.marker(e.latlng).addTo(m); });
    setTimeout(() => m.invalidateSize(), 400);
    const cerrar = () => { m.remove(); fondo.remove(); };
    $("[data-no]", fondo).onclick = cerrar;
    $("#foto-negocio", fondo).onchange = async (e) => {
      const a = e.target.files[0]; if (!a) return;
      try { foto = await achicarFoto(a, 360); $("#vista-foto", fondo).innerHTML = `<img src="${foto}" alt="">`; } catch { aviso("No se pudo leer esa imagen"); }
    };
    $("form", fondo).onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      if (!ubic) return aviso("Toca el mapa donde está el negocio");
      const tel = String(f.get("telefono")).trim();
      if (String(tel).replace(/\D/g, "").length < 10) return aviso("Escribe un teléfono válido");
      const datos = {
        nombre: String(f.get("nombre")).trim(), tipo: f.get("tipo"), rif: String(f.get("rif")).trim().toUpperCase(), telefono: tel,
        dir: String(f.get("dir")).trim(), ubicacion: { lat: ubic.lat, lng: ubic.lng }, foto: foto || null, activo: f.get("activo") === "on",
        pagoMovil: String(f.get("pmTel") || "").trim()
          ? { banco: String(f.get("pmBanco") || "").trim(), telefono: String(f.get("pmTel")).trim(), cedula: String(f.get("pmCed") || "").trim().toUpperCase() } : null,
      };
      if (datos.pagoMovil && (!datos.pagoMovil.banco || String(datos.pagoMovil.telefono).replace(/\D/g, "").length < 10)) return aviso("Completa el banco y el teléfono del pago móvil (o déjalos vacíos)");
      const bt = $("button:not([type])", e.target); bt.disabled = true;
      try {
        const ref = n ? doc(db, "negocios", n.id) : doc(collection(db, "negocios"));
        const lote = writeBatch(db);
        lote.set(ref, { ...datos, ...(n ? {} : { creado: serverTimestamp() }) }, { merge: true });
        // Copia en cada producto lo que los clientes necesitan ver (nombre, logo, tipo y si está activo).
        productos.filter((p) => p.negocioId === ref.id).forEach((p) => lote.update(doc(db, "productos", p.id), copiaNegocio(datos)));
        await lote.commit();
        aviso(n ? "Negocio guardado" : "Negocio agregado. Ahora carga sus productos.");
        cerrar();
        if (!n) verProductos({ id: ref.id, ...datos }); else ir(ruta, true);
      } catch (err) { console.error(err); aviso("No se pudo guardar. ¿Publicaste las reglas nuevas?"); bt.disabled = false; }
    };
  }
  // Datos del negocio copiados en cada producto (para la lista de Comida rápida sin leer cada negocio).
  const copiaNegocio = (n) => ({ negocioNombre: n.nombre, negocioFoto: n.foto || null, tipo: n.tipo, negocioActivo: n.activo !== false });

  let productosAbiertos = null;   // negocio cuya lista de productos está abierta
  function pintarProductosAbiertos() {
    const caja = $("#lista-productos");
    if (!caja || !productosAbiertos) return;
    const lista = productos.filter((p) => p.negocioId === productosAbiertos.id);
    caja.innerHTML = lista.length ? lista.map((p) => `
      <div class="fila-producto${p.activo === false ? " apagado" : ""}">
        <div class="foto-producto">${p.foto ? `<img src="${esc(p.foto)}" alt="">` : icono(TIPOS_NEGOCIO[p.tipo]?.icono || "carrito")}</div>
        <div class="info"><b>${esc(p.nombre)}</b><span>${usd(p.precio)}${p.categoria ? ` · ${esc(p.categoria)}` : ""}${p.vendidos ? ` · ${p.vendidos} pedidos` : ""}${p.activo === false ? " · agotado" : ""}</span></div>
        <button type="button" class="boton secundario chico" data-editar-producto="${p.id}">Editar</button>
        <button type="button" class="boton secundario chico" data-agotado="${p.id}">${p.activo === false ? "Hay" : "Agotado"}</button>
        <button type="button" class="quitar" data-borrar-producto="${p.id}" aria-label="Borrar">${icono("basura")}</button>
      </div>`).join("") : `<p class="nota">Sin productos todavía.</p>`;
    $$("[data-editar-producto]", caja).forEach((b) => (b.onclick = () => editarProducto(productosAbiertos, productos.find((p) => p.id === b.dataset.editarProducto))));
    $$("[data-agotado]", caja).forEach((b) => (b.onclick = () => {
      const p = productos.find((x) => x.id === b.dataset.agotado);
      updateDoc(doc(db, "productos", p.id), { activo: p.activo === false }).catch(() => aviso("No se pudo cambiar"));
    }));
    $$("[data-borrar-producto]", caja).forEach((b) => (b.onclick = () => {
      const p = productos.find((x) => x.id === b.dataset.borrarProducto);
      if (confirm(`¿Borrar «${p.nombre}»?`)) deleteDoc(doc(db, "productos", p.id)).then(() => aviso("Producto borrado"), () => aviso("No se pudo borrar"));
    }));
  }
  function verProductos(n) {
    productosAbiertos = n;
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<div class="ventana"><h2>${icono("carrito")} Productos de ${esc(n.nombre)}</h2>
      <p class="nota">Toca «Agotado» cuando no haya, y los clientes no podrán pedirlo.</p>
      <button class="boton" id="nuevo-producto">${icono("mas")} Agregar producto</button>
      <div id="lista-productos" style="margin:12px 0"></div>
      <button class="boton secundario" type="button" data-cerrar>Listo</button></div>`;
    document.body.append(fondo);
    // Al cerrar se redibuja la lista (mientras hay una ventana abierta el panel no se redibuja solo).
    $("[data-cerrar]", fondo).onclick = () => { productosAbiertos = null; fondo.remove(); ir(ruta, true); };
    $("#nuevo-producto", fondo).onclick = () => editarProducto(n, null);
    pintarProductosAbiertos();
  }
  function editarProducto(n, p) {
    let foto = p?.foto || null;
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<form class="ventana"><h2>${p ? "Editar producto" : `Nuevo producto · ${esc(n.nombre)}`}</h2>
      <div class="foto-negocio-fila"><div class="foto-producto grande" id="vista-foto-p">${foto ? `<img src="${esc(foto)}" alt="">` : icono("carrito")}</div>
        <label class="boton secundario">${icono("descargar")} Foto<input type="file" accept="image/*" id="foto-producto" hidden></label></div>
      <label>Nombre<input name="nombre" maxlength="60" required value="${esc(p?.nombre || "")}" placeholder="Ej.: Hamburguesa clásica, Harina PAN 1 kg"></label>
      <label>Precio ($)<input name="precio" type="number" step="0.01" min="0.01" required value="${p ? Number(p.precio).toFixed(2) : ""}" placeholder="0.00"></label>
      <label>Descripción (opcional)<input name="desc" maxlength="100" value="${esc(p?.desc || "")}" placeholder="Ej.: Con papas y refresco"></label>
      <label>Categoría (opcional)<input name="categoria" maxlength="30" list="categorias-${esc(n.id)}" value="${esc(p?.categoria || "")}" placeholder="Ej.: Bebidas, Víveres, Combos"></label>
      <datalist id="categorias-${esc(n.id)}">${[...new Set(productos.filter((x) => x.negocioId === n.id && x.categoria).map((x) => x.categoria))].map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
      ${p && p.vendidos ? `<p class="nota">${icono("estrella")} Pedido ${p.vendidos} ${p.vendidos === 1 ? "vez" : "veces"} · <button type="button" class="enlace" data-cero>Poner en cero</button></p>` : ""}
      <button class="boton">Guardar</button>
      <button class="boton secundario" type="button" data-no>Cancelar</button></form>`;
    document.body.append(fondo);
    $("[data-no]", fondo).onclick = () => fondo.remove();
    if ($("[data-cero]", fondo)) $("[data-cero]", fondo).onclick = () => updateDoc(doc(db, "productos", p.id), { vendidos: 0 }).then(() => { aviso("Contador en cero"); $("[data-cero]", fondo).closest("p").remove(); }, () => aviso("No se pudo"));
    $("#foto-producto", fondo).onchange = async (e) => {
      const a = e.target.files[0]; if (!a) return;
      try { foto = await achicarFoto(a, 320); $("#vista-foto-p", fondo).innerHTML = `<img src="${foto}" alt="">`; } catch { aviso("No se pudo leer esa imagen"); }
    };
    $("form", fondo).onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const precio = Math.round(Number(f.get("precio")) * 100) / 100;
      if (!(precio > 0)) return aviso("Escribe el precio");
      const cat = String(f.get("categoria") || "").trim().replace(/\s+/g, " ");
      const datos = { nombre: String(f.get("nombre")).trim(), precio, desc: String(f.get("desc")).trim(), categoria: cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : "", foto: foto || null, negocioId: n.id, ...copiaNegocio(n) };
      const bt = $("button:not([type])", e.target); bt.disabled = true;
      try {
        if (p) await updateDoc(doc(db, "productos", p.id), datos);
        else await addDoc(collection(db, "productos"), { ...datos, activo: true, creado: serverTimestamp() });
        aviso(p ? "Producto guardado" : "Producto agregado");
        fondo.remove();
      } catch (err) { console.error(err); aviso("No se pudo guardar. ¿Publicaste las reglas nuevas?"); bt.disabled = false; }
    };
    setTimeout(() => $("input[name=nombre]", fondo).focus(), 50);
  }

  // ---------- Publicidad: un anuncio de un negocio que ven todos los clientes ----------
  function vistaPublicidad() {
    const hoy = new Date();
    const estado = (x) => !x.activo ? ["", "Pausado"] : fecha(x.hasta) <= hoy ? ["mal", "Vencido"] : fecha(x.desde) > hoy ? ["alerta", "Programado"] : ["ok", "Activo"];
    const enAire = anuncios.filter((x) => estado(x)[1] === "Activo").length;
    const viejo = publicidad && publicidad.activo && publicidad.foto && !anuncios.length;
    $("#vista").innerHTML = `
      <div class="caja"><h2>${icono("megafono")} Publicidad de negocios</h2>
        <p class="nota">Los anuncios salen como <b>banner en el carrusel del inicio</b> de los pasajeros (no a los motorizados). Se muestran hasta <b>5</b> a la vez, en otro orden cada vez que abren la app. Al tocarlo se abre el <b>WhatsApp del negocio</b>. Se apaga solo el día de vencimiento.</p>
        <p><b>${enAire}</b> en el aire ahora${enAire > 5 ? ` (se muestran 5 al azar)` : ""}.</p>
        <button class="boton" id="nuevo-anuncio">${icono("mas")} Nuevo anuncio</button>
        ${viejo ? `<button class="boton secundario" id="importar-viejo">${icono("deshacer")} Pasar el anuncio anterior («${esc(publicidad.negocio || "sin nombre")}») al sistema nuevo</button>` : ""}</div>
      <div class="lista">${anuncios.length ? anuncios.slice().sort((x, y) => (fecha(y.hasta) || 0) - (fecha(x.hasta) || 0)).map((x) => {
        const [c, t] = estado(x);
        const pct = x.vistas ? Math.round(((x.toques || 0) / x.vistas) * 100) : 0;
        return `<article class="tarjeta anuncio-admin">
          <img src="${esc(x.imagen)}" alt="">
          <div class="info"><h3>${esc(x.negocio)} <span class="pildora ${c}">${t}</span></h3>
            <p>${icono("reloj")} ${fechaCortaDe(x.desde)} al ${fechaCortaDe(x.hasta)} · ${icono("telefono")} ${esc(x.telefono)}</p>
            <p><b>${x.vistas || 0}</b> vistas · <b>${x.toques || 0}</b> toques (${pct}%)</p></div>
          <div class="acciones">
            <a class="boton verde chico" target="_blank" rel="noopener" href="${esc(enlaceWhatsapp(numeroWhatsapp(x.telefono), reporteAnuncio(x)))}">${icono("chat")} Enviar reporte</a>
            <button class="boton secundario chico" data-editar-anuncio="${x.id}">Editar</button>
            <button class="boton secundario chico" data-pausar-anuncio="${x.id}">${x.activo ? "Pausar" : "Activar"}</button>
            <button class="quitar" data-borrar-anuncio="${x.id}" aria-label="Borrar">${icono("basura")}</button></div>
        </article>`;
      }).join("") : `<div class="vacio">${icono("megafono")}Todavía no hay anuncios.</div>`}</div>
      <form class="caja" id="form-promo"><h2>${icono("campana")} Aviso a todos los pasajeros</h2>
        <p class="nota">Les llega como notificación aunque tengan la app cerrada. Entre las 9 p.m. y las 7 a.m. no se envía: queda programado para las 7 a.m. <b>Solo noticias de Whereapp</b> (descuentos, avisos): no pongas publicidad de negocios aquí, Play Store no lo permite.</p>
        <label>Título<input name="titulo" maxlength="60" required placeholder="Ej.: ¡Hoy 50% en mototaxi!"></label>
        <label>Mensaje<textarea name="cuerpo" maxlength="160" required placeholder="Ej.: Solo hasta las 6 p.m. Pide desde la app."></textarea></label>
        <button class="boton">${icono("enviar")} Enviar aviso</button></form>
      <div class="caja"><h2>${icono("reloj")} Últimos avisos</h2><div id="lista-promos">${promos.length ? promos.slice(0, 10).map((x) => `
        <div class="fila"><span><b>${esc(x.titulo)}</b>${x.negocio ? ` <small class="nota">· patrocinado por ${esc(x.negocio)}</small>` : ""}<br><small class="nota">${fechaTexto(x.creado)}</small></span>
          <span class="pildora ${x.estado === "enviado" ? "ok" : x.estado === "error" ? "mal" : "alerta"}">${x.estado === "enviado" ? `Enviado a ${x.enviados || 0}` : x.estado === "programado" ? "Sale a las 7 a.m." : x.estado === "error" ? "No se pudo" : "Enviando…"}</span></div>`).join("") : `<p class="nota">Todavía no has enviado avisos.</p>`}</div></div>`;
    $("#nuevo-anuncio").onclick = () => editarAnuncio(null);
    if ($("#importar-viejo")) $("#importar-viejo").onclick = () => editarAnuncio({ negocio: publicidad.negocio || "", telefono: /^https?:/.test(publicidad.enlace || "") ? "" : publicidad.enlace || "", imagen: publicidad.foto, activo: true }, true);
    $$("[data-editar-anuncio]").forEach((b) => (b.onclick = () => editarAnuncio(anuncios.find((x) => x.id === b.dataset.editarAnuncio))));
    $$("[data-pausar-anuncio]").forEach((b) => (b.onclick = () => { const x = anuncios.find((y) => y.id === b.dataset.pausarAnuncio); updateDoc(doc(db, "anuncios", x.id), { activo: !x.activo }).catch(() => aviso("No se pudo cambiar")); }));
    $$("[data-borrar-anuncio]").forEach((b) => (b.onclick = () => { const x = anuncios.find((y) => y.id === b.dataset.borrarAnuncio); if (confirm(`¿Borrar el anuncio de ${x.negocio}?`)) deleteDoc(doc(db, "anuncios", x.id)).catch(() => aviso("No se pudo borrar")); }));
    $("#form-promo").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      if (!confirm("¿Enviar este aviso a todos los pasajeros?")) return;
      enviarPromo({ titulo: String(f.get("titulo")).trim(), cuerpo: String(f.get("cuerpo")).trim() }).then((ok) => ok && e.target.reset());
    };
  }
  const fechaCortaDe = (t) => { const f = fecha(t); return f ? f.toLocaleDateString("es-VE", { day: "numeric", month: "short" }) : "—"; };
  const reporteAnuncio = (x) => `Hola ${x.negocio}, te escribe Whereapp. Así va tu anuncio (del ${fechaCortaDe(x.desde)} al ${fechaCortaDe(x.hasta)}):\n\n`
    + `• ${x.vistas || 0} personas lo vieron\n• ${x.toques || 0} tocaron para escribirte por WhatsApp\n\n¡Gracias por anunciarte con nosotros!`;
  // Aviso (push) a todos los pasajeros: lo envía el servidor (Cloud Functions).
  async function enviarPromo(datos) {
    try {
      await addDoc(collection(db, "promos"), { ...datos, estado: "pendiente", creado: serverTimestamp() });
      aviso("Aviso en camino. Mira abajo cuándo sale.");
      return true;
    } catch (e) { console.error(e); aviso("No se pudo enviar. ¿Publicaste las reglas nuevas?"); return false; }
  }
  function editarAnuncio(x, importar = false) {
    let imagen = x?.imagen || null;
    const dia = (t, extra = 0) => { const f = fecha(t) || new Date(Date.now() + extra * DIA); return f.toLocaleDateString("en-CA", { timeZone: "America/Caracas" }); };
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<form class="ventana"><h2>${x && !importar ? "Editar anuncio" : "Nuevo anuncio"}</h2>
      <label>Negocio<input name="negocio" maxlength="40" required value="${esc(x?.negocio || "")}" placeholder="Ej.: Guajira Network"></label>
      <label>WhatsApp del negocio<input name="telefono" maxlength="20" inputmode="tel" required value="${esc(x?.telefono || "")}" placeholder="0414-1234567"></label>
      <label>Imagen del banner (horizontal, ej. 1200 × 700)</label>
      <label class="foto-banner" id="vista-banner">${imagen ? `<img src="${esc(imagen)}" alt="">` : `${icono("descargar")}<span>Toca para elegir la imagen</span>`}<input type="file" accept="image/*" id="imagen-anuncio" hidden></label>
      <div class="dos"><div><label>Desde<input name="desde" type="date" required value="${dia(x?.desde)}"></label></div>
        <div><label>Hasta (se apaga solo)<input name="hasta" type="date" required value="${dia(x?.hasta, 30)}"></label></div></div>
      <label class="opcion"><input type="checkbox" name="activo" ${x?.activo === false ? "" : "checked"}><span>Activo</span></label>
      <button class="boton">Guardar</button><button class="boton secundario" type="button" data-no>Cancelar</button></form>`;
    document.body.append(fondo);
    $("[data-no]", fondo).onclick = () => fondo.remove();
    $("#imagen-anuncio", fondo).onchange = async (e) => {
      const a = e.target.files[0]; if (!a) return;
      try { imagen = await achicarFoto(a, 1200); $("#vista-banner", fondo).querySelector("img")?.remove(); $("#vista-banner", fondo).insertAdjacentHTML("afterbegin", `<img src="${imagen}" alt="">`); $("#vista-banner span", fondo)?.remove(); $("#vista-banner .ico", fondo)?.remove(); }
      catch { aviso("No se pudo leer esa imagen"); }
    };
    $("form", fondo).onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      if (!imagen) return aviso("Elige la imagen del banner");
      if (!numeroWhatsapp(f.get("telefono"))) return aviso("Escribe un WhatsApp válido, ej. 0414-1234567");
      const desde = new Date(f.get("desde") + "T00:00:00-04:00"), hasta = new Date(f.get("hasta") + "T23:59:59-04:00");
      if (!(hasta > desde)) return aviso("La fecha «hasta» debe ser después de «desde»");
      const datos = { negocio: String(f.get("negocio")).trim(), telefono: String(f.get("telefono")).trim(), imagen, desde: Timestamp.fromDate(desde), hasta: Timestamp.fromDate(hasta), activo: f.get("activo") === "on" };
      const bt = $("button:not([type])", e.target); bt.disabled = true;
      try {
        if (x && x.id) await updateDoc(doc(db, "anuncios", x.id), datos);
        else await addDoc(collection(db, "anuncios"), { ...datos, vistas: 0, toques: 0, creado: serverTimestamp() });
        if (importar) await setDoc(doc(db, "config", "publicidad"), { activo: false }, { merge: true });
        aviso("Anuncio guardado"); fondo.remove(); ir(ruta, true);
      } catch (err) { console.error(err); aviso("No se pudo guardar (¿imagen muy pesada o faltan las reglas nuevas?)"); bt.disabled = false; }
    };
  }

  // ---------- Lugares: puntos de referencia que ven clientes y motorizados ----------
  let capaLugares = null;
  function vistaLugares() {
    $("#vista").innerHTML = `
      <h1 class="titulo">Puntos de referencia</h1>
      <p class="nota">Toca el mapa donde está el lugar (una bodega, una cancha, la casa de alguien conocido, un sector…) y ponle nombre. Lo verán todos los clientes y motorizados en sus mapas.</p>
      <div class="mapa" id="mapa-lugares" style="height:380px"></div>
      <div class="caja" style="margin-top:14px"><h2>${icono("usuario")} Lugares que piden tus pasajeros</h2>
        <p class="nota">Destinos y puntos que escribieron en sus viajes y que el mapa todavía no conoce. Revisa que el punto esté bien y agrégalo.</p>
        <div id="lista-piden"><p class="nota">Buscando…</p></div></div>
      <div class="caja" style="margin-top:14px"><h2>Agregados por ti</h2><div id="lista-lugares"></div></div>`;
    // El mapa se crea después de que la vista está en su lugar.
    setTimeout(() => {
      if (!$("#mapa-lugares") || mapaLugares) return;
      mapaLugares = nuevoMapa("mapa-lugares", "libre");
      mapaLugares.setView(CENTRO, 15, { animate: false });
      capaLugares = mostrarLugares(mapaLugares, (l) => aviso(`${l.n} · ${tipoLugar(l.t).nombre}`));
      mapaLugares.on("click", (e) => nuevoLugar(e.latlng));
      pintarListaLugares();
      pintarPiden();
    }, 0);
  }
  function pintarListaLugares() {
    const caja = $("#lista-lugares");
    if (!caja) return;
    caja.innerHTML = lugaresPropios.length ? lugaresPropios.map((l) => `
      <div class="fila-mi-lugar"><span class="punto-tipo" style="background:${tipoLugar(l.t).color}">${icono(tipoLugar(l.t).icono)}</span>
        <b>${esc(l.n)}</b><small>${esc(tipoLugar(l.t).nombre)}</small>
        <button class="quitar" data-ver="${l.id}" aria-label="Ver en el mapa">${icono("pin")}</button>
        <button class="quitar" data-borrar-lugar="${l.id}" aria-label="Borrar">${icono("basura")}</button></div>`).join("")
      : `<p class="nota">Todavía no agregaste lugares.</p>`;
    $$("[data-ver]", caja).forEach((b) => (b.onclick = () => {
      const l = lugaresPropios.find((x) => x.id === b.dataset.ver);
      if (mapaLugares) { mapaLugares.flyTo([l.lat, l.lng], 17, { duration: 0.6 }); $("#mapa-lugares").scrollIntoView({ behavior: "smooth", block: "center" }); }
    }));
    $$("[data-borrar-lugar]", caja).forEach((b) => (b.onclick = async () => {
      const l = lugaresPropios.find((x) => x.id === b.dataset.borrarLugar);
      if (!confirm(`¿Borrar «${l.n}»?`)) return;
      await deleteDoc(doc(db, "lugares", l.id));
      aviso("Lugar borrado");
      if (capaLugares) capaLugares.recargar();
    }));
  }
  // Lugares que nombran los pasajeros en sus viajes y que el mapa no conoce (de las últimas 100 carreras).
  const PERSONALES = /^(mi ubicaci|casa|mi casa|donde|aqui|aquí|trabajo|destino|origen|punto|ubicaci|cerca de|frente|al lado)|casa de |de mi |mi madre|mami|amigo|parada|^calle \d+$/i;
  async function pintarPiden() {
    const caja = $("#lista-piden");
    if (!caja) return;
    let conocidos = [];
    try { conocidos = await cargarLugares(); } catch {}
    conocidos = [...conocidos, ...lugaresPropios];
    const grupos = new Map();
    carreras.forEach((c) => [c.origen, c.destino, ...(c.paradas || [])].forEach((p) => {
      if (!p || typeof p.lat !== "number" || !p.dir) return;
      const n = String(p.dir).trim().replace(/\s+/g, " ");
      if (n.length < 3 || PERSONALES.test(n)) return;
      const k = normalizar(n);
      const g = grupos.get(k) || { n, puntos: [] };
      g.puntos.push(p); grupos.set(k, g);
    }));
    const lista = [...grupos.values()].map((g) => {
      const lat = g.puntos.reduce((s, p) => s + p.lat, 0) / g.puntos.length, lng = g.puntos.reduce((s, p) => s + p.lng, 0) / g.puntos.length;
      return { ...g, lat, lng };
    }).filter((g) => !conocidos.some((l) => {
      const a = normalizar(l.n), b = normalizar(g.n);
      return (a.includes(b) || b.includes(a)) && lineaRecta(l, g) < 0.4;
    })).sort((a, b) => b.puntos.length - a.puntos.length).slice(0, 25);
    caja.innerHTML = lista.length ? lista.map((g, i) => `
      <div class="fila-mi-lugar"><span class="punto-tipo" style="background:#db2777">${icono("pin")}</span>
        <b>${esc(g.n)}</b><small>${g.puntos.length} ${g.puntos.length === 1 ? "viaje" : "viajes"}</small>
        <button class="quitar" data-ver-piden="${i}" aria-label="Ver en el mapa">${icono("pin")}</button>
        <button class="boton chico" data-agregar-piden="${i}">${icono("mas")} Agregar</button></div>`).join("")
      : `<p class="nota">Por ahora tus pasajeros solo piden lugares que el mapa ya conoce.</p>`;
    $$("[data-ver-piden]", caja).forEach((b) => (b.onclick = () => {
      const g = lista[Number(b.dataset.verPiden)];
      if (mapaLugares) { mapaLugares.flyTo([g.lat, g.lng], 18, { duration: 0.6 }); $("#mapa-lugares").scrollIntoView({ behavior: "smooth", block: "center" }); }
    }));
    $$("[data-agregar-piden]", caja).forEach((b) => (b.onclick = () => {
      const g = lista[Number(b.dataset.agregarPiden)];
      if (mapaLugares) { mapaLugares.setView([g.lat, g.lng], 18, { animate: false }); $("#mapa-lugares").scrollIntoView({ block: "center" }); }
      nuevoLugar(window.L.latLng(g.lat, g.lng), g.n, () => pintarPiden());
    }));
  }
  function nuevoLugar(latlng, sugerido = "", alGuardar = null) {
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<form class="ventana"><h2>Nuevo punto de referencia</h2>
      <label>Nombre<input name="n" maxlength="50" required placeholder="Ej.: Bodega Los Primos, Cancha del sector, Sector Las Palmas" value="${esc(sugerido)}"></label>
      ${sugerido ? `<p class="nota">El punto es el promedio de donde lo marcaron los pasajeros. Si no está bien, cancela, toca el sitio correcto en el mapa y escribe el nombre.</p>` : ""}
      <label>Tipo<select name="t">${TIPOS_PARA_AGREGAR.map((t) => `<option value="${t}">${esc(tipoLugar(t).nombre)}</option>`).join("")}</select></label>
      <button class="boton">Guardar</button>
      <button class="boton secundario" type="button" data-no>Cancelar</button></form>`;
    document.body.append(fondo);
    const marca = window.L.marker(latlng).addTo(mapaLugares);
    const cerrar = () => { fondo.remove(); if (mapaLugares) mapaLugares.removeLayer(marca); };
    $("[data-no]", fondo).onclick = cerrar;
    $("form", fondo).onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const n = String(f.get("n")).trim();
      const bt = $("button[type=submit], button:not([type])", e.target);
      if (!n || bt?.disabled) return;
      if (bt) bt.disabled = true;
      try {
        await addDoc(collection(db, "lugares"), { n, t: f.get("t"), lat: latlng.lat, lng: latlng.lng, creado: serverTimestamp() });
        aviso(`«${n}» agregado. Ya lo ven todos.`);
        cerrar();
        if (capaLugares) capaLugares.recargar();
        if (alGuardar) alGuardar();
      } catch (err) {
        console.error(err);
        aviso("No se pudo guardar. ¿Publicaste las reglas nuevas de Firebase?");
        if (bt) bt.disabled = false;
      }
    };
    setTimeout(() => $("input", fondo).focus(), 50);
  }

  // ---------- Números ----------
  function quincena(f) {
    const mes = f.toLocaleString("es-VE", { month: "short", year: "numeric" });
    return { clave: `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${f.getDate() <= 15 ? 1 : 2}`, texto: `${f.getDate() <= 15 ? "1–15" : "16–fin"} ${mes}` };
  }
  function vistaStats() {
    const dias = visitas.dias || {};
    const hoy = hoyLocal();
    const semana = Object.entries(dias).filter(([d]) => new Date(d) > new Date(Date.now() - 7 * DIA)).reduce((s, [, n]) => s + n, 0);
    const porQuincena = {};
    pagos.forEach((p) => {
      const f = fecha(p.fecha); if (!f) return;
      const q = quincena(f);
      porQuincena[q.clave] ??= { texto: q.texto, total: 0, n: 0 };
      porQuincena[q.clave].total += p.monto || 0; porQuincena[q.clave].n++;
    });
    const filasQ = Object.entries(porQuincena).sort(([a], [b]) => b.localeCompare(a));
    const totalCobrado = pagos.reduce((s, p) => s + (p.monto || 0), 0);
    const ranking = motos.map((m) => ({ m, n: llamadas[m.id] || 0, c: carreras.filter((c) => c.motoUid === m.id && c.estado === "terminada").length }))
      .sort((a, b) => b.n - a.n);
    const haceDias = (n) => Date.now() - n * DIA;
    const cliApp = clientes.filter((c) => c.enApp).length;
    const cliActivos = clientes.filter((c) => (fecha(c.ultimaVez) || 0) > haceDias(7)).length;
    const motosReales = motos.filter((m) => m.usuario !== "prueba");
    const motoApp = motosReales.filter((m) => m.enApp).length;
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
    $("#vista").innerHTML = `
      <h1 class="titulo">${icono("grafica")} Reportes · últimos 30 días</h1>
      <div id="reportes"></div>
      <h1 class="titulo">${icono("descargar")} App instalada</h1>
      <div class="cifras">
        <div class="cifra"><b>${cliApp}</b><span>Clientes con la app (${pct(cliApp, clientes.length)}%)</span></div>
        <div class="cifra"><b>${clientes.length}</b><span>Clientes registrados</span></div>
        <div class="cifra"><b>${cliActivos}</b><span>Usaron Whereapp (7 días)</span></div>
      </div>
      <div class="cifras"><div class="cifra"><b>${motoApp} de ${motosReales.length}</b><span>Motorizados con la app</span></div></div>
      <p class="nota">Cuenta a quien abrió Whereapp desde la app instalada (APK) al menos una vez, desde el 5 de octubre en adelante. Si alguien la desinstala, no se puede saber. En Clientes ves quién la tiene (${icono("descargar")} App).</p>
      <h1 class="titulo">Visitas a la app</h1>
      <div class="cifras">
        <div class="cifra"><b>${Number(dias[hoy]) || 0}</b><span>Hoy</span></div>
        <div class="cifra"><b>${Number(semana) || 0}</b><span>Últimos 7 días</span></div>
        <div class="cifra"><b>${Number(visitas.total) || 0}</b><span>En total</span></div>
      </div>
      <h1 class="titulo">Pagos cobrados</h1>
      <div class="cifras"><div class="cifra"><b>${usd(totalCobrado)}</b><span>Total cobrado</span></div>
        <div class="cifra"><b>${usd(filasQ[0]?.[1].total || 0)}</b><span>Última quincena</span></div></div>
      <div class="caja"><table class="tabla"><tr><th>Quincena</th><th class="num">Pagos</th><th class="num">Cobrado</th></tr>
        ${filasQ.map(([, q]) => `<tr><td>${q.texto}</td><td class="num">${q.n}</td><td class="num">${usd(q.total)}</td></tr>`).join("") || `<tr><td colspan="3">Sin pagos todavía</td></tr>`}</table></div>
      <h1 class="titulo">Llamadas por motorizado</h1>
      <div class="caja"><table class="tabla"><tr><th>Motorizado</th><th class="num">Llamadas</th><th class="num">Carreras*</th></tr>
        ${ranking.map((x) => `<tr><td>${esc(x.m.nombre)}</td><td class="num">${x.n}</td><td class="num">${x.c}</td></tr>`).join("") || `<tr><td colspan="3">Sin motorizados</td></tr>`}</table>
        <p class="nota">* Carreras terminadas entre las últimas 100.</p></div>`;
    cargarReportes();
  }
}
