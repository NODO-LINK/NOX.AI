// Whereapp — app del cliente: pedir carrera, ver motorizados, seguir la carrera y calificar.

import {
  signInAnonymously, onAuthStateChanged, signOut, deleteUser,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, writeBatch, collection, query, where, onSnapshot, serverTimestamp, increment,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  auth, db, NOMBRE, SERVICIOS, $, $$, esc, usd, fecha, fechaTexto, estrellas, promedio, habilitado, leerTarifas, escucharTarifas, recargos, precio, precioLleno, descuento, textoDescuento, ruta, botonTema, botonInstalar, registroSw, escucharChat, abrirChat,
  ICONOS, icono, nuevoMapa, mostrarLugares, tipoLugar, normalizar, marcarRecorrido, filasRecorrido, transicion, activarBarra, progreso, afinarEta, lineaRecta, compartirCarrera, aviso, elegirMotivo, MOTIVOS_CLIENTE, avisoSinConfigurar,
  pintarFotos, fotosDe, leerOpiniones, listaOpiniones, coincideLugar, ordenarLugares, politicasAceptadas, aceptarPoliticas, ENLACE_POLITICAS, VERSION_POLITICAS, PIE_LEGAL, avisoCookies, sonarAlerta, cargarLugares, CENTRO, ASPECTOS, insigniasSeguridad, FORMAS_PAGO, aBs, bs, textoCobro,
  hoyLocal,
  enApp, WHATSAPP, enlaceWhatsapp, ANUNCIO_PREDETERMINADO, htmlPublicidad,
  colorMarca, enlaceDescarga, TIPOS_NEGOCIO, numeroWhatsapp, totalPedido, resumenPedido, mensajePedido,
  precioCodigo, textoRecibo, RAPIDOS_CLIENTE, enviarMensaje, botonesRapidos, conBs, activarPush, avisosAlEntrar, olvidarPush, hayBuscadorGoogle, buscarGoogle, lugarGoogle,
} from "./comun.js?v=114";
import { volar, dibujarLinea, confeti, isla, contar, vibrar, cambiarPestana, transicionCompartida } from "./efectos.js?v=114";

if (!avisoSinConfigurar()) iniciar();

function iniciar() {
  const L = window.L;
  let usuario = null, cliente = null, tarifas = null, bloqueado = false;
  let rutaActual = "inicio", mapa = null;
  const PRINCIPALES = ["inicio", "carrera", "cuenta"];
  let accionSalir = () => {};
  let escuchaAtras = false, entradaPropia = false;
  // QR del motorizado (…/?moto=ID): al entrar se abre su perfil para pedirle.
  let motoDelQr = new URLSearchParams(location.search).get("moto");
  let motos = [], carreras = [], cancelarSubs = [];
  // Estado del formulario de pedido (se conserva al cambiar de pestaña).
  // puntos[0] = A (donde te buscan), los del medio = paradas, el último = B (destino).
  const pedido = { tipo: SERVICIOS[0], puntos: [], refs: [], retorno: false, agregando: false, nota: "", para: null, km: null, linea: null, oferta: null, ofertaTocada: false,
    formaPago: (() => { try { return localStorage.getItem("whereapp.pago") || "usd"; } catch { return "usd"; } })() };
  const MAX_PUNTOS = 6;
  let lugares = null;   // lugares de El Moján para el buscador y las sugerencias

  // Mientras se guarda el registro, el aviso de sesión nueva no debe mostrar el formulario otra vez.
  let registrando = false;

  onAuthStateChanged(auth, async (u) => {
    cancelarSubs.forEach((f) => f()); cancelarSubs = [];
    // Nada del usuario anterior debe quedar (si otra persona entra en este teléfono).
    if (typeof seguimiento !== "undefined") {
      if (seguimiento.quitar) seguimiento.quitar();
      if (seguimiento.quitarChat) seguimiento.quitarChat();
      Object.assign(seguimiento, { id: null, motoUid: null, quitar: null, quitarChat: null, sinLeer: 0, ubic: null, info: null, memoria: {}, alMover: null, rastro: [], movido: 0, moto: null });
      escucharOfertas(null);
      cerrarNotificacion();
    }
    carreras = []; motos = []; tiendaLista = false;   // al cambiar de cuenta, la tienda se vuelve a escuchar
    Object.assign(pedido, { puntos: [], refs: [], retorno: false, agregando: false, km: null, linea: null, nota: "", para: null, oferta: null, ofertaBs: null, ofertaTocada: false, paradaPendiente: false, yoIntentado: false });
    usuario = u;
    if (registrando) return;
    if (!u) return pantallaEntrada();
    const s = await getDoc(doc(db, "clientes", u.uid)).catch(() => "sin-senal");
    // Sin señal no se sabe si tiene ficha: se usan los datos guardados en el teléfono (antes salía la pantalla de entrar).
    if (s === "sin-senal") { const r = recordados.leer(); cliente = r && r.nombre ? r : null; }
    else cliente = s && s.exists() ? s.data() : null;
    if (!cliente || !cliente.nombre) return pantallaEntrada();
    recordados.guardar({ nombre: cliente.nombre, telefono: cliente.telefono, ...(cliente.cedula ? { cedula: cliente.cedula } : {}) });
    arrancar();
  });

  // ---------- Entrada: nombre y teléfono (sin verificación por SMS) ----------
  // Los datos del cliente se recuerdan en este teléfono para entrar con un solo toque la próxima vez.
  const recordados = {
    leer() { try { return JSON.parse(localStorage.getItem("whereapp.datos")) || null; } catch { return null; } },
    guardar(d) { try { localStorage.setItem("whereapp.datos", JSON.stringify(d)); } catch {} },
    borrar() { try { localStorage.removeItem("whereapp.datos"); } catch {} },
  };
  const telBonito = (t) => String(t || "").replace(/^\+58(\d{3})(\d{7})$/, "0$1-$2");

  function pantallaEntrada(forzarFormulario = false) {
    $("#cabecera").hidden = true; $("#barra").hidden = true; $("#widget").hidden = true; document.body.classList.add("sin-barra");
    document.body.classList.remove("con-widget");
    const guardados = forzarFormulario ? null : recordados.leer();
    const pie = `<p class="nota" style="text-align:center;margin-top:18px">${PIE_LEGAL}</p>`;
    // Una sola app: los motorizados entran desde aquí (la app recuerda el modo para la próxima vez).
    const enlaceMoto = `<a class="enlace-modo" href="moto.html" data-modo="moto">Entrar como motorizado</a>`;
    // Casilla para aceptar la política (solo si no la ha aceptado en este teléfono).
    const casilla = politicasAceptadas() ? "" : `<label class="opcion acepto"><input type="checkbox" id="acepto"><span>Acepto los <a href="terminos.html" target="_blank">términos y condiciones</a> y la <a href="privacidad.html" target="_blank">política de privacidad y de cookies</a></span></label>`;
    const falta = () => {
      if (!$("#acepto") || $("#acepto").checked) return false;
      aviso("Para entrar, acepta la política de privacidad y de cookies");
      const l = $(".acepto"); l.classList.remove("falta"); void l.offsetWidth; l.classList.add("falta");
      return true;
    };
    const cabeza = `<div class="logo">${NOMBRE}</div><div class="logo-sub">${SERVICIOS.length > 1 ? "Delivery y mototaxi" : "Mototaxi"} en El Moján</div>`;

    if (guardados) {
      const iniciales = guardados.nombre.split(" ").slice(0, 2).map((p) => p[0]).join("").toUpperCase();
      $("#vista").innerHTML = `<div class="entrada">${cabeza}
        <div class="caja" style="text-align:center">
          <div class="avatar" style="margin:4px auto 12px;width:64px;height:64px;font-size:1.3rem">${esc(iniciales)}</div>
          <h2>¡Hola de nuevo, ${esc(guardados.nombre.split(" ")[0])}!</h2>
          <p class="nota">${esc(guardados.nombre)} · ${esc(telBonito(guardados.telefono))}</p>
          ${casilla}
          <button class="boton" id="continuar">Entrar como ${esc(guardados.nombre.split(" ")[0])}</button>
          <button class="boton secundario" id="otros">No soy yo / cambiar datos</button>
          ${enlaceMoto}
        </div>${pie}</div>`;
      transicion();
      $("#continuar").onclick = () => { if (!falta()) entrar(guardados, $("#continuar")); };
      $("#otros").onclick = () => pantallaEntrada(true);
      return;
    }

    const previos = recordados.leer() || {};
    $("#vista").innerHTML = `<div class="entrada">${cabeza}
      <form class="caja" id="registro"><h2>Entra con tus datos</h2>
        <label for="nombre">Nombre completo</label>
        <input id="nombre" maxlength="80" autocomplete="name" placeholder="Ej.: María José Pérez González" value="${esc(previos.nombre)}" required>
        <label for="tel">Teléfono</label>
        <input id="tel" type="tel" inputmode="tel" placeholder="0414-1234567" autocomplete="tel" value="${esc(telBonito(previos.telefono))}" required>
        ${casilla}
        <button class="boton">Entrar</button>
        ${enlaceMoto}
        <p class="nota">Tus datos quedan guardados en este teléfono para que la próxima vez entres con un toque.</p>
      </form>${pie}</div>`;
    transicion();
    $("#registro").onsubmit = (e) => {
      e.preventDefault();
      const nombre = $("#nombre").value.trim().replace(/\s+/g, " ");
      const telefono = normalizarTel($("#tel").value);
      if (nombre.split(" ").length < 2 || nombre.length < 5) return aviso("Escribe tu nombre y apellido");
      if (!telefono) return aviso("Escribe un teléfono válido, ej. 0414-1234567");
      if (falta()) return;
      entrar({ nombre, telefono }, $("#registro button"));
    };
  }

  async function entrar(datos, boton) {
    boton.disabled = true;
    registrando = true;
    try {
      // Si en este teléfono había otra persona (otro número), se crea una cuenta nueva para ella.
      if (usuario) {
        const previo = await getDoc(doc(db, "clientes", usuario.uid)).catch(() => null);
        if (previo && previo.exists() && previo.data().telefono && previo.data().telefono !== datos.telefono) { await signOut(auth); usuario = null; }
      }
      // Lo que se guarda: solo nombre y teléfono (la cédula de un cliente viejo se queda como está).
      datos = { nombre: datos.nombre, telefono: datos.telefono };
      const cred = usuario ? { user: usuario } : await signInAnonymously(auth);
      usuario = cred.user;
      aceptarPoliticas();
      cliente = { ...datos, creado: serverTimestamp(), politicas: VERSION_POLITICAS };
      await setDoc(doc(db, "clientes", usuario.uid), cliente, { merge: true });
      recordados.guardar(datos);
      cliente = (await getDoc(doc(db, "clientes", usuario.uid)).catch(() => null))?.data() || cliente;
      registrando = false;
      arrancar();
    } catch (err) {
      console.error(err);
      registrando = false;
      boton.disabled = false;
      aviso(err.code === "auth/operation-not-allowed" || err.code === "auth/admin-restricted-operation"
        ? "Falta activar la entrada Anónima en Firebase (Authentication → Método de acceso → Anónimo)."
        : err.code === "permission-denied"
        ? "Firebase no dejó guardar tus datos: faltan publicar las reglas de Whereapp (Firestore → Reglas)."
        : `No se pudo entrar. Revisa tu internet e intenta de nuevo. (${err.code || "error"})`);
    }
  }

  function normalizarTel(v) {
    let d = String(v).replace(/\D/g, "");
    if (d.startsWith("58")) d = d.slice(2);
    if (d.startsWith("0")) d = d.slice(1);
    return d.length === 10 ? "+58" + d : null;
  }

  // ---------- App ----------
  async function arrancar() {
    // Barra de abajo (Inicio · Actividad · Cuenta) en las pantallas principales; en las demás, flecha de volver arriba.
    $("#cabecera").hidden = false;
    $("#cabecera").innerHTML = `<div class="dentro"><div class="con-atras"><button class="boton secundario redondo-chico atras-inicio" id="atras" aria-label="Volver al inicio" hidden>${icono("flecha", "girada")}</button>
      <div><div class="logo">${NOMBRE}</div><div class="logo-sub">Mototaxi en El Moján</div></div></div>
      <div class="derecha"></div></div>`;
    $("#cabecera .derecha").prepend(botonInstalar(), botonTema());
    $$("#barra button").forEach((b) => (b.onclick = () => (!tarifas ? aviso("Cargando… un momento") : b.dataset.ruta === rutaActual ? null : cambiarPestana(b, () => ir(b.dataset.ruta, true)))));
    const salir = () => {
      const c = carreraActual();
      if (c && c.estado !== "terminada") return aviso("Tienes una carrera en curso: termínala o cancélala antes de salir.");
      if (confirm("¿Salir de Whereapp?")) olvidarPush(auth.currentUser && auth.currentUser.uid).then(() => signOut(auth));
    };
    accionSalir = salir;
    // Si actualizamos los términos o la privacidad, se avisa una vez (con «Entendido» quedan aceptados).
    if (!politicasAceptadas()) setTimeout(avisoCookies, 2000);
    $("#widget").onclick = () => ir("carrera");
    $("#atras").onclick = () => atras();
    if (!escuchaAtras) {
      escuchaAtras = true;
      addEventListener("popstate", (e) => {
        // Llegó al fondo del historial (sin ventana abierta): vuelve al inicio.
        if (cliente && !e.state && rutaActual !== "inicio" && !$("body > .modal, body > .selector")) volverInicio();
      });
    }
    tarifas = await leerTarifas();
    // Tarifas en vivo: el recargo de lluvia aparece apenas el admin lo enciende.
    // Si está escribiendo, se espera a que termine (si no, se le cierra el teclado).
    cancelarSubs.push(escucharTarifas((t) => {
      tarifas = t;
      if (!enPedido() || $(".selector")) return;
      if (tecleando()) $("#vista").addEventListener("focusout", () => setTimeout(() => { if (enPedido() && !$(".selector") && !tecleando()) vistaPedir(); }, 200), { once: true });
      else vistaPedir();
    }));
    contarVisita();
    marcarUso();
    avisosAlEntrar(usuario.uid, "cliente");
    // Anuncio del administrador (ej.: "pide la app por WhatsApp"): solo para quien usa la página web.
    if (!enApp()) cancelarSubs.push(onSnapshot(doc(db, "config", "anuncio"), (d) => {
      anuncio = d.exists() ? d.data() : null;
      if (rutaActual === "motorizados") vistaMotorizados();
      if (rutaActual === "inicio") vistaInicio();
    }, () => {}));
    // Publicidad de negocios: banners en el carrusel del inicio (hasta 5, en otro orden cada vez que abre la app).
    cancelarSubs.push(onSnapshot(query(collection(db, "anuncios"), where("activo", "==", true)), (s) => {
      anuncios = s.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (rutaActual === "inicio" && !tecleando()) vistaInicio();
    }, () => {}));
    // Bloqueado por el administrador (por su cuenta, su teléfono o su cédula): no puede pedir.
    bloqueado = false;
    for (const id of [usuario.uid, cliente.telefono, cliente.cedula].filter(Boolean)) {
      const b = await getDoc(doc(db, "bloqueados", id)).catch(() => null);
      if (b && b.exists()) { bloqueado = { motivo: b.data().motivo || "" }; break; }
    }

    cancelarSubs.push(onSnapshot(query(collection(db, "motorizados"), where("activo", "==", true)), (s) => {
      const antes = JSON.stringify(motos.map(sinUbicacion));
      // Primero los libres, luego los que tienen una carrera en curso; dentro de cada grupo, por calificación.
      motos = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => habilitado(m) && m.deTurno !== false)
        .sort((a, b) => !!a.enCarrera - !!b.enCarrera || promedio(b) - promedio(a) || (b.ratingCount || 0) - (a.ratingCount || 0));
      // La ubicación de los motorizados cambia seguido; solo se redibuja si cambió otra cosa.
      if (rutaActual === "motorizados" && JSON.stringify(motos.map(sinUbicacion)) !== antes) vistaMotorizados();
      if (motoDelQr) abrirMotoDelQr();
      // Si un motorizado deja de estar disponible, su oferta ya no se puede aceptar.
      if (rutaActual === "carrera" && JSON.stringify(motos.map(sinUbicacion)) !== antes) pintarOfertas();
    }));
    let primeraVez = true;
    // Con metadatos: así se sabe si un pedido hecho sin señal todavía no llegó al servidor.
    cancelarSubs.push(onSnapshot(query(collection(db, "carreras"), where("clienteUid", "==", usuario.uid)), { includeMetadataChanges: true }, (s) => {
      const nuevas = s.docs.map((d) => ({ id: d.id, ...d.data(), ...(d.metadata.hasPendingWrites ? { _pendiente: true } : {}) }));
      if (JSON.stringify(nuevas) === JSON.stringify(carreras)) return;   // solo cambió el estado de la conexión
      const antes = carreraActual();
      carreras = nuevas;
      const ahora = carreraActual();
      $("#punto").hidden = !ahora;
      if (rutaActual === "inicio" && !!antes !== !!ahora) vistaInicio();
      actualizarSeguimiento(antes);
      escucharOfertas(ahora);
      if (ahora && antes && ahora.id === antes.id && ahora.llegoEn && !antes.llegoEn && !ahora.recogido) {
        const quien = (ahora.motoNombre || "Tu motorizado").split(" ")[0];
        const donde = ahora.negocio ? `Está en ${ahora.negocio.nombre} retirando tu pedido` : "Está afuera esperándote en el punto A";
        isla(`¡${quien} llegó!`, donde, icono("campana"));
        notificarCarrera(`¡${quien} llegó!`, donde, { sonar: true });
      }
      if (ahora && antes && antes.estado !== ahora.estado) {
        if (ahora.estado === "aceptada") { isla(`¡${String(ahora.motoNombre || "Tu motorizado").split(" ")[0]} aceptó tu ${ahora.negocio ? "pedido" : "carrera"}!`, ahora.negocio ? "Ahora envíale el pedido al negocio por WhatsApp" : `${ahora.motoMoto || "Moto"}${ahora.motoPlaca ? ` · Placa ${ahora.motoPlaca}` : ""}`, icono("moto")); confeti(); }
        if (ahora.estado === "esperando" && antes.estado === "aceptada") aviso("El motorizado canceló. Buscando otro…");
        if (ahora.estado === "terminada") { isla("¡Llegaste!", "Carrera terminada. Gracias por viajar con Whereapp", icono("check")); confeti(); }
        if (rutaActual !== "carrera") return ir("carrera");
      }
      // Al abrir la app con una carrera activa, se va directo a "Mi carrera".
      if (primeraVez) { primeraVez = false; if (ahora && rutaActual !== "carrera") return ir("carrera"); }
      if (rutaActual === "carrera") vistaCarrera();
    }));
    ir(carreraActual() ? "carrera" : "inicio");
    // Accesos directos del ícono (mantener presionado) o del widget: ?ir=viaje | casa | carrera
    const atajo = new URLSearchParams(location.search).get("ir");
    if (atajo) {
      try { history.replaceState(null, "", location.pathname); } catch {}
      if (carreraActual() || atajo === "carrera") ir("carrera");
      else if (atajo === "casa") {
        const casa = favoritos.leer().find((f) => f.tipo === "casa");
        if (casa) irConDestino({ lat: casa.lat, lng: casa.lng, n: casa.n });
        else { aviso("Guarda tu casa: márcala como destino (B) y toca la estrella"); ir("viaje"); }
      } else if (atajo === "viaje") ir("viaje");
    }
  }

  const textoBloqueo = () => `Tu cuenta está bloqueada${bloqueado && bloqueado.motivo ? `: ${bloqueado.motivo}` : ""}. Comunícate con el administrador por WhatsApp (0422-0447096).`;
  function abrirMotoDelQr() {
    const id = motoDelQr; motoDelQr = null;
    try { history.replaceState(history.state, "", location.pathname); } catch {}
    if (carreraActual()) return;   // con un viaje en curso no se interrumpe
    const m = motos.find((x) => x.id === id);
    ir("motorizados");
    if (m) setTimeout(() => verPerfil(m), 350);
    else aviso("Ese motorizado no está de turno ahora. Puedes pedirle a otro.");
  }
  const sinUbicacion = ({ ubicacion, ...resto }) => resto;
  const tecleando = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && $("#vista").contains(a); };
  const tiempo = (c) => (c.creada && c.creada.toMillis ? c.creada.toMillis() : Date.now());
  function carreraActual() {
    return carreras
      .filter((c) => c.estado === "esperando" || c.estado === "aceptada" || (c.estado === "terminada" && !c.calificada))
      .sort((a, b) => tiempo(b) - tiempo(a))[0] || null;
  }

  // "pedir" (a un motorizado) y "publicar" (a todos, con el precio que pone el cliente) usan la misma pantalla.
  let cerrarSelector = null, ultimoPrecio = 0;
  let anuncio = null, anuncios = [];
  // Orden al azar fijo mientras la app está abierta (rota cada vez que se abre).
  const azar = new Map();
  const anunciosVigentes = () => {
    const ahora = new Date();
    return anuncios.filter((x) => x.imagen && (!fecha(x.desde) || fecha(x.desde) <= ahora) && fecha(x.hasta) > ahora)
      .map((x) => { if (!azar.has(x.id)) azar.set(x.id, Math.random()); return x; })
      .sort((a, b) => azar.get(a.id) - azar.get(b.id)).slice(0, 5);
  };
  // Cada anuncio cuenta una vista por vez que se abre la app (no cada vez que se redibuja el inicio).
  const vistos = new Set();
  const contarVistas = (lista) => lista.forEach((x) => {
    if (vistos.has(x.id)) return;
    vistos.add(x.id);
    updateDoc(doc(db, "anuncios", x.id), { vistas: increment(1) }).catch(() => {});
  });
  const claveAnuncio = () => "whereapp.anuncio." + String((anuncio && anuncio.texto) || "").length + ":" + String((anuncio && anuncio.texto) || "").slice(0, 30);
  function htmlAnuncio() {
    if (!anuncio || !anuncio.activo || enApp()) return "";
    try { if (localStorage.getItem(claveAnuncio()) === "x") return ""; } catch {}
    const texto = anuncio.texto || ANUNCIO_PREDETERMINADO;
    const wa = enlaceWhatsapp(WHATSAPP, `Hola, soy ${cliente.nombre}. Quiero la app de Whereapp para mi teléfono.`);
    return `<div class="anuncio"><button class="quitar" id="cerrar-anuncio" aria-label="Cerrar">${icono("cerrar")}</button>
      <div class="anuncio-ico">${icono("descargar")}</div>
      <p>${esc(texto)}</p>
      <div class="botones">${enlaceDescarga(anuncio.enlace) ? `<a class="boton" href="${esc(enlaceDescarga(anuncio.enlace))}" target="_blank" rel="noopener">${icono("descargar")} Descargar la app</a>` : ""}
        <a class="boton verde" href="${esc(wa)}" target="_blank" rel="noopener">${icono("chat")} Pedirla por WhatsApp</a></div></div>`;
  }
  // Botones de cerrar del anuncio y la publicidad (salen en Publicar y en Motorizados).
  function atarAnuncios() {
    if ($("#cerrar-anuncio")) $("#cerrar-anuncio").onclick = () => { try { localStorage.setItem(claveAnuncio(), "x"); } catch {} $(".anuncio").remove(); };
  }
  function enPedido() { return rutaActual === "pedir" || rutaActual === "publicar" || rutaActual === "encargo" || rutaActual === "viaje"; }
  const publicando = () => rutaActual === "publicar";

  function ir(r, sinEntrada) {
    // "Pedir" ya no es pestaña: se llega desde "Pedir a este" y se marca Motorizados.
    if (r === "pedir" && !pedido.para) r = "motorizados";
    if (r === "publicar" || r === "viaje") pedido.para = null;
    // Al salir de un pedido de negocio hacia un viaje normal, el formulario vuelve a empezar.
    if ((r === "publicar" || r === "pedir" || r === "viaje") && pedido.negocio) limpiarEncargo();
    if (r === "encargo" && !pedido.negocio) r = "inicio";
    // Tienda apagada: comida y mercado no se abren (ni por enlaces viejos).
    if (!TIENDA && ["mercado", "comida", "negocio", "encargo"].includes(r)) r = "inicio";
    if (!["viaje", "publicar", "pedir", "encargo"].includes(r)) { pedido.destinoPendiente = null; esperandoSenal = false; }
    busquedaTienda = ""; categoriaActual = null;
    if (r === "publicar" || r === "encargo") pedido.codigo = null;
    rutaActual = r;
    // Pantallas principales (Inicio, Actividad, Cuenta): con barra abajo. Las demás: flecha de volver arriba.
    const principal = PRINCIPALES.includes(r);
    if ($("#atras")) $("#atras").hidden = principal;
    $("#barra").hidden = !principal;
    document.body.classList.toggle("sin-barra", !principal);
    document.body.classList.toggle("modo-viaje", r === "viaje" || r === "publicar" || r === "pedir" || r === "encargo");
    if (r !== "inicio" && !(history.state && history.state.seccion)) { history.pushState({ seccion: 1 }, ""); entradaPropia = true; }
    // Al volver al inicio con la barra se quita la entrada extra (solo la que puso esta misma visita): así un solo "atrás" sale de la app.
    if (r === "inicio" && history.state && history.state.seccion) {
      if (entradaPropia) history.back(); else history.replaceState(null, "");
      entradaPropia = false;
    }
    if (principal) activarBarra(r);
    if (mapa) { mapa.remove(); mapa = null; }
    // El mapa del selector se cierra bien (si no, su GPS seguiría encendido).
    if (cerrarSelector) cerrarSelector();
    const sel = $(".selector");
    if (sel) { sel.remove(); document.body.classList.remove("con-selector"); }
    seguimiento.alMover = null;
    ({ inicio: vistaInicio, cuenta: vistaCuenta, viaje: vistaPedir, pedir: vistaPedir, publicar: vistaPedir, encargo: vistaPedir, motorizados: vistaMotorizados, carrera: vistaCarrera,
       mercado: vistaMercado, comida: vistaComida, negocio: vistaNegocio })[r]();
    refrescarVivo();
    if (!sinEntrada) transicion();
    window.scrollTo(0, 0);
  }

  // ---------- Inicio estilo app de servicios: saludo, buscador, servicios, banners y negocios ----------
  // Comida rápida y Mercado están apagados por ahora (Whereapp es solo mototaxi + publicidad).
  // Para volver a encenderlos basta con poner TIENDA = true (y mostrar Negocios en el panel).
  const TIENDA = false;
  const SECCIONES = [
    { r: "viaje", t: "Mototaxi", i: "moto" },
    TIENDA && { r: "comida", t: "Comida rápida", i: "comida" },
    TIENDA && { r: "mercado", t: "Mercado", i: "carrito" },
    { r: "motorizados", t: "Motorizados", i: "usuario" },
  ].filter(Boolean);
  // A qué recuadro pertenece cada pantalla (para volver con la animación al recuadro correcto).
  const seccionDe = (r) => (r === "pedir" ? "motorizados" : r === "publicar" ? "viaje" : r === "negocio" ? (negocioActual?.tipo === "comida" ? "comida" : "mercado") : r === "encargo" ? (pedido.volverA || "mercado") : r);
  function vistaInicio() {
    if (TIENDA) cargarTienda();
    const activa = carreraActual();
    const d = descuento(tarifas);
    const banners = [
      d && { a: "viaje", c: "b-descuento", t: "¡50% de descuento!", s: d.motivo, i: "dinero" },
      { a: "motorizados", c: "b-seguro", t: "Viaja seguro", s: "Revisa foto, nombre y placa antes de montarte", i: "escudo" },
      TIENDA && { a: "comida", c: "b-comida", t: "¿Hambre?", s: "Pide comida rápida y te la llevan", i: "comida" },
      TIENDA && { a: "mercado", c: "b-mercado", t: "Mercado a tu casa", s: "Haz tus compras sin salir", i: "carrito" },
    ].filter(Boolean);
    // Publicidad de negocios: después del primer banner de Whereapp.
    const pubs = anunciosVigentes();
    banners.splice(1, 0, ...pubs.map((x) => ({ pub: x })));
    const cerca = TIENDA ? negocios.slice(0, 10) : [];
    // Atajos: Casa y Trabajo (de "Mis lugares") y los últimos destinos a los que fue.
    const favs = favoritos.leer();
    const atajos = ["casa", "trabajo"].map((t) => ({ t, f: favs.find((f) => f.tipo === t) }));
    const recientes = destinosRecientes(3);
    $("#vista").innerHTML = `<div class="inicio-y">
      <div class="saludo-y"><div><h1>Hola, ${esc(String(cliente.nombre).split(" ")[0])}</h1><p>${icono("pin")} El Moján, Zulia</p></div>
        <button class="avatar-y" data-ir="cuenta" aria-label="Tu cuenta">${esc(iniciales(cliente.nombre))}</button></div>
      <button class="buscador-y" data-hoja>${icono("buscar")}<span>¿A dónde vas?</span><b>${icono("moto")}</b></button>
      <div class="atajos-y">${atajos.map(({ t, f }) => f
        ? `<button class="atajo-y" data-destino="fav:${favs.indexOf(f)}">${icono(TIPOS_MIOS[t].icono)}<span><b>${esc(TIPOS_MIOS[t].nombre)}</b><small>${esc(f.n)}</small></span></button>`
        : `<button class="atajo-y vacio-y" data-guardar-atajo="${t}">${icono(TIPOS_MIOS[t].icono)}<span><b>${esc(TIPOS_MIOS[t].nombre)}</b><small>Guardar</small></span></button>`).join("")}</div>
      ${recientes.length ? `<div class="recientes-y">${recientes.map((r, k) => `
        <button data-destino="rec:${k}">${icono("reloj")}<span><b>${esc(r.dir)}</b><small>Viaje reciente</small></span>${icono("flecha")}</button>`).join("")}</div>` : ""}
      ${activa ? `<button class="activa-y" data-ir="carrera"><span class="en-curso"></span><b>${activa.negocio ? "Tu pedido está en curso" : "Tu viaje está en curso"}</b><small>Ver ${icono("flecha")}</small></button>` : ""}
      <div class="servicios-y">${SECCIONES.map((x, k) => `
        <button class="recuadro servicio-y" data-seccion="${x.r}" style="animation-delay:${k * 0.05}s"><span class="ico-y">${icono(x.i)}</span><b>${x.t}</b></button>`).join("")}</div>
      <div class="carrusel-y">${banners.map((x) => x.pub ? `
        <button class="banner-y anuncio-y" data-anuncio="${esc(x.pub.id)}" aria-label="Publicidad de ${esc(x.pub.negocio)}"><img src="${esc(x.pub.imagen)}" alt="" loading="lazy"><i class="etiqueta-pub">Publicidad</i></button>` : `
        <button class="banner-y ${x.c}" data-ir="${x.a}"><span><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span>${icono(x.i)}</button>`).join("")}</div>
      ${cerca.length ? `<div class="titulo-y"><h2>Negocios cerca de ti</h2><button data-ir="comida">Ver todo ${icono("flecha")}</button></div>
        <div class="fila-negocios-y">${cerca.map((n) => `
          <button class="negocio-mini-y" data-negocio="${n.id}">
            <span class="portada-y">${n.foto ? `<img src="${esc(n.foto)}" alt="" loading="lazy">` : icono(TIPOS_NEGOCIO[n.tipo]?.icono || "carrito")}</span>
            <b>${esc(n.nombre)}</b><small>${esc(TIPOS_NEGOCIO[n.tipo]?.corto || "")}</small></button>`).join("")}</div>` : ""}
      ${htmlAnuncio()}
      <p class="nota pie-legal">${PIE_LEGAL}</p></div>`;
    atarAnuncios();
    const abrir = (el, r) => { if (!tarifas) return aviso("Cargando… un momento"); transicionCompartida(el, () => ir(r, true), () => $("#vista")); };
    $$(".servicio-y").forEach((b) => (b.onclick = () => (b.dataset.seccion === "viaje" && tarifas ? hojaBuscar() : abrir(b, b.dataset.seccion))));
    $$("#vista [data-ir]").forEach((b) => (b.onclick = () => (PRINCIPALES.includes(b.dataset.ir) ? ir(b.dataset.ir) : abrir(b, b.dataset.ir))));
    $$("[data-negocio]").forEach((b) => (b.onclick = () => { negocioActual = negocios.find((n) => n.id === b.dataset.negocio); if (negocioActual) abrir(b, "negocio"); }));
    $$("[data-destino]").forEach((b) => (b.onclick = () => {
      const [cual, k] = b.dataset.destino.split(":");
      const l = cual === "fav" ? favs[Number(k)] : recientes[Number(k)];
      if (!l) return;
      if (carreraActual()) return aviso("Ya tienes un viaje en curso");
      irConDestino({ lat: l.lat, lng: l.lng, n: l.n || l.dir }, b);
    }));
    $$("[data-guardar-atajo]").forEach((b) => (b.onclick = () => hojaBuscar({ modo: "guardar", tipo: b.dataset.guardarAtajo })));
    $(".buscador-y").onclick = () => { if (!tarifas) return aviso("Cargando… un momento"); hojaBuscar(); };
    contarVistas(pubs);
    $$("[data-anuncio]").forEach((b) => (b.onclick = () => {
      const x = pubs.find((y) => y.id === b.dataset.anuncio);
      const n = x && numeroWhatsapp(x.telefono);
      if (!n) return;
      updateDoc(doc(db, "anuncios", x.id), { toques: increment(1) }).catch(() => {});
      window.open(enlaceWhatsapp(n, `Hola ${x.negocio}, vi su anuncio en Whereapp.`), "_blank");
    }));
    consejosInicio();
  }

  // Últimos destinos distintos (de viajes terminados, sin pedidos de negocios).
  function destinosRecientes(cuantos) {
    const vistos = [];
    carreras.filter((c) => c.estado === "terminada" && !c.negocio && c.destino).sort((a, b) => tiempo(b) - tiempo(a)).forEach((c) => {
      if (vistos.length < cuantos && !vistos.some((v) => lineaRecta(v, c.destino) < 0.05)) vistos.push(c.destino);
    });
    return vistos;
  }
  // Pedir un mototaxi ya con el destino (B) puesto: A sale del GPS (o lo marca el pasajero).
  function irConDestino(l, desde) {
    limpiarEncargo();
    Object.assign(pedido, { puntos: [], refs: [], retorno: false, agregando: false, km: null, linea: null, para: null, oferta: null, ofertaBs: null, ofertaTocada: false, paradaPendiente: false, yoIntentado: false,
      refA: "", verRefA: false, destinoPendiente: { lat: l.lat, lng: l.lng, n: String(l.n || "Destino").slice(0, 200) } });
    if (desde) transicionCompartida(desde, () => ir("viaje", true), () => $("#vista")); else ir("viaje");
  }

  // ---------- Hoja de búsqueda (estilo Yummy): escribir a dónde vas y elegir ----------
  // modo "destino": elige a dónde vas y abre el pedido con el precio (A = tu ubicación).
  // modo "guardar": guarda Casa o Trabajo sin pedir ningún viaje.
  function hojaBuscar({ modo = "destino", tipo = null } = {}) {
    if ($(".hoja-buscar")) return;
    if (modo === "destino" && carreraActual()) return aviso("Ya tienes un viaje en curso");
    const guardar = modo === "guardar", origen = modo === "origen";
    const t = guardar ? TIPOS_MIOS[tipo] : null;
    const caja = document.createElement("div");
    caja.className = "hoja-buscar";
    caja.innerHTML = `
      <div class="hb-arriba">
        <button class="hb-volver" aria-label="Volver">${icono("flecha", "girada")}</button>
        <h2>${guardar ? `Guardar ${esc(t.nombre.toLowerCase())}` : origen ? "¿Dónde te buscamos?" : "¿A dónde vas?"}</h2>
      </div>
      <div class="hb-campos">
        ${guardar || origen ? "" : `<div class="hb-campo origen"><i class="hb-punto a"></i><span>Tu ubicación actual</span></div>`}
        <label class="hb-campo destino"><i class="hb-punto ${guardar ? "fav" : origen ? "a" : "b"}"></i>
          <input id="hb-texto" type="search" autocomplete="off" enterkeyhint="search" placeholder="${guardar ? "Busca dirección o lugar" : "Busca un lugar, sector o calle"}">
          <button type="button" class="hb-borrar" hidden aria-label="Borrar">${icono("cerrar")}</button></label>
      </div>
      <div class="hb-lista" id="hb-lista"></div>`;
    document.body.append(caja);
    document.body.classList.add("con-hoja");
    const input = $("#hb-texto", caja), lista = $("#hb-lista", caja), borrar = $(".hb-borrar", caja);
    const cerrar = () => { caja.classList.add("sale"); document.body.classList.remove("con-hoja"); setTimeout(() => caja.remove(), 200); };
    $(".hb-volver", caja).onclick = cerrar;
    setTimeout(() => input.focus(), 280);

    // Elegido el lugar: se guarda (Casa/Trabajo) o se abre el pedido con ese destino.
    const listo = (l) => {
      if (guardar) {
        const lugar = { n: String(l.n || t.nombre).slice(0, 60), tipo, lat: l.lat, lng: l.lng };
        favoritos.guardar([lugar, ...favoritos.leer().filter((f) => f.tipo !== tipo && !mismoSitio(f, l))]);
        cerrar(); vibrar(15);
        aviso(`${t.nombre} ${tipo === "trabajo" ? "guardado" : "guardada"}: ${lugar.n}`);
        if (rutaActual === "inicio") vistaInicio();
        return;
      }
      cerrar();
      if (origen) {
        pedido.puntos[0] = L.latLng(l.lat, l.lng); pedido.refs[0] = String(l.n || "Punto de recogida").slice(0, 200); pedido.km = null;
        recalcular().then(() => { if (enPedido()) vistaPedir(); });
        return;
      }
      irConDestino({ lat: l.lat, lng: l.lng, n: l.n });
    };
    const elegir = async (l) => {
      if (l.accion === "mapa") return fijarEnMapa(null);
      if (l.accion === "aqui") return usarMiUbicacion();
      if (l.gid) {
        const g = await lugarGoogle(l.gid, l.n);
        if (!g) return aviso("No se pudo abrir ese lugar");
        l = g;
      }
      if (!enZona(l)) return aviso("Ese lugar queda fuera de la zona de Whereapp.");
      listo(l);
    };

    // Lista: sin escribir, tus lugares y viajes recientes; escribiendo, lo que coincide (y Google, si responde).
    let items = [];
    const pintarLista = (q) => {
      const accion = guardar || origen
        ? [{ accion: "aqui", n: "Usar mi ubicación actual", sub: "Si estás ahí ahora mismo", ic: "ubicarme", c: "#16a34a" },
           { accion: "mapa", n: "Fijar en el mapa", sub: "Mueve el mapa hasta el punto exacto", ic: "pin", c: "#1d4ed8" }]
        : [{ accion: "mapa", n: "Fijar en el mapa", sub: "Mueve el mapa hasta el punto exacto", ic: "pin", c: "#1d4ed8" }];
      const favs = guardar ? [] : favoritos.leer().map((f) => ({ ...f, sub: tipoMio(f).nombre, ic: tipoMio(f).icono, c: tipoMio(f).color }));
      if (q.length < 2) {
        const recientes = guardar ? [] : destinosRecientes(4).map((r) => ({ lat: r.lat, lng: r.lng, n: r.dir, sub: "Viaje reciente", ic: "reloj", c: "#64748b" }));
        items = [...favs, ...recientes, ...accion];
      } else {
        const nq = normalizar(q);
        const mios = favs.filter((f) => normalizar(f.n).includes(nq));
        const hallados = ordenarLugares(lugares || [], q, null, 8).map((l) => ({ ...l, sub: tipoLugar(l.t).nombre, ic: tipoLugar(l.t).icono, c: tipoLugar(l.t).color }));
        items = [...mios, ...hallados, ...accion];
      }
      lista.innerHTML = (q.length >= 2 && items.length === accion.length ? `<p class="nota hb-nada">No encontramos «${esc(q)}». Fíjalo en el mapa:</p>` : "")
        + items.map((l, k) => `<button class="hb-fila${l.accion ? " accion" : ""}" data-k="${k}" style="animation-delay:${Math.min(k, 8) * 25}ms">
          <span class="lugar" style="background:${l.c}">${icono(l.ic)}</span><span><b>${esc(l.n)}</b>${l.sub ? `<small>${esc(l.sub)}</small>` : ""}</span></button>`).join("");
      $$("[data-k]", lista).forEach((b) => (b.onclick = () => elegir(items[Number(b.dataset.k)])));
      // Google debajo, si la clave funciona.
      clearTimeout(input._google);
      if (q.length >= 3 && hayBuscadorGoogle()) input._google = setTimeout(async () => {
        const gs = await buscarGoogle(q, null);
        if (!gs.length || input.value.trim() !== q) return;
        const base = items.length;
        items = [...items, ...gs.map((g) => ({ gid: g.id, n: g.n, sub: `${g.sub} · Google`, ic: "pin", c: "#1d4ed8" }))];
        lista.insertAdjacentHTML("beforeend", gs.map((g, k) => `<button class="hb-fila" data-k="${base + k}"><span class="lugar" style="background:#1d4ed8">${icono("pin")}</span><span><b>${esc(g.n)}</b><small>${esc(g.sub)} · Google</small></span></button>`).join(""));
        $$("[data-k]", lista).forEach((b) => (b.onclick = () => elegir(items[Number(b.dataset.k)])));
      }, 450);
    };
    input.addEventListener("input", () => { borrar.hidden = !input.value; pintarLista(input.value.trim()); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { const p = items.find((x) => !x.accion); if (p && input.value.trim().length >= 2) elegir(p); } });
    borrar.onclick = () => { input.value = ""; borrar.hidden = true; pintarLista(""); input.focus(); };
    pintarLista("");
    if (!lugares) cargarLugares().then((l) => { lugares = l; if (document.body.contains(caja)) pintarLista(input.value.trim()); }).catch(() => {});

    // Casa/Trabajo con el GPS: se centra el mapa donde estás para confirmar con el pin.
    function usarMiUbicacion() {
      if (!navigator.geolocation) return fijarEnMapa(null);
      aviso("Buscando dónde estás…");
      navigator.geolocation.getCurrentPosition(
        (p) => (origen ? listo({ lat: p.coords.latitude, lng: p.coords.longitude, n: "Mi ubicación actual" }) : fijarEnMapa({ lat: p.coords.latitude, lng: p.coords.longitude })),
        () => { aviso("No se pudo usar el GPS. Fíjalo en el mapa."); fijarEnMapa(null); },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
    }

    // Fijar en el mapa: un pin en el centro, el nombre del lugar más cercano y un solo botón.
    function fijarEnMapa(centro) {
      input.blur();
      const capa = document.createElement("div");
      capa.className = "hb-mapa";
      capa.innerHTML = `<div id="hb-mapa-m"></div>
        <div class="hb-pin"><div class="hb-aguja" style="--c:${guardar ? t.color : origen ? "#16a34a" : "var(--marca)"}">${guardar ? icono(t.icono) : `<span>${origen ? "A" : "B"}</span>`}</div><i></i></div>
        <div class="hb-mapa-arriba"><button class="hb-volver" aria-label="Volver">${icono("flecha", "girada")}</button>
          <div class="hb-etiqueta"><small>${guardar ? esc(t.nombre) : origen ? "Te buscamos aquí" : "Destino"}</small><b id="hb-cerca">Mueve el mapa hasta el punto</b></div></div>
        <div class="hb-mapa-abajo"><button class="boton" id="hb-confirmar">${icono("check")} ${guardar ? `Guardar ${esc(t.nombre.toLowerCase())} aquí` : origen ? "Búscame aquí" : "Confirmar destino"}</button></div>`;
      caja.append(capa);
      const m = nuevoMapa("hb-mapa-m", "libre", { yo: true });
      const inicio = centro || (pedido.puntos[0] ? { lat: pedido.puntos[0].lat, lng: pedido.puntos[0].lng } : null);
      m.setView(inicio ? [inicio.lat, inicio.lng] : CENTRO, inicio ? 17 : 15, { animate: false });
      setTimeout(() => m.invalidateSize(), 60);
      let movido = !!centro;
      m.miUbicacion.then((aqui) => { if (aqui && !movido && document.body.contains(capa)) m.setView(aqui, 17); });
      mostrarLugares(m, (l) => m.flyTo([l.lat, l.lng], Math.max(m.getZoom(), 17), { duration: 0.4 }));
      const etiqueta = $("#hb-cerca", capa);
      let cerca = null;
      const nombrar = () => {
        const c = m.getCenter();
        cerca = null; let mejor = 0.18;   // km
        // Primero calles y lugares concretos; el nombre de un sector o del pueblo solo si no hay nada más cerca.
        let sector = null, ds = 0.6;
        for (const l of [...favoritos.leer(), ...(lugares || [])]) {
          const d = lineaRecta(c, l);
          if (l.t === "sector") { if (d < ds) { ds = d; sector = { l, d }; } continue; }
          if (d < mejor) { mejor = d; cerca = { l, d }; }
        }
        if (!cerca && sector) cerca = { l: sector.l, d: 1 };
        etiqueta.textContent = !cerca ? "Punto en el mapa" : cerca.d < 0.04 ? cerca.l.n : `Cerca de ${cerca.l.n}`;
      };
      m.on("movestart", () => { movido = true; capa.classList.add("moviendo"); });
      m.on("moveend", () => { capa.classList.remove("moviendo"); nombrar(); });
      nombrar();
      $(".hb-volver", capa).onclick = () => { m.remove(); capa.remove(); };
      $("#hb-confirmar", capa).onclick = () => {
        const c = m.getCenter();
        if (!L.latLngBounds(m.options.maxBounds).contains(c)) return aviso("Ese punto está fuera de El Moján");
        const n = !cerca ? "Punto en el mapa" : cerca.d < 0.04 ? cerca.l.n : `Cerca de ${cerca.l.n}`;
        m.remove();
        listo({ lat: c.lat, lng: c.lng, n });
      };
    }
  }

  // ---------- Consejos la primera vez: burbujas que señalan lo principal ----------
  function consejosInicio() {
    let visto = false;
    try { visto = localStorage.getItem("whereapp.consejos") === "1"; } catch {}
    // En las pruebas automáticas (navegador manejado por un programa) no salen, salvo que se pidan con ?consejos.
    if (visto || $(".consejo") || (navigator.webdriver && !/consejos/.test(location.search))) return;
    const pasos = [
      { el: ".buscador-y", t: "Toca aquí para pedir un mototaxi. Tu ubicación se pone sola." },
      { el: ".atajos-y", t: "Guarda tu casa y tu trabajo para pedir con un solo toque." },
      { el: ".servicios-y", t: TIENDA ? "Comida rápida, mercado a tu casa y la lista de motorizados." : "Pide tu mototaxi o mira la lista de motorizados de turno." },
      { el: '#barra [data-ruta="carrera"]', t: "En Actividad ves tu viaje en vivo y tu historial con recibos." },
      { el: '#barra [data-ruta="cuenta"]', t: "En Cuenta: tus lugares, tu contacto de confianza y ayuda." },
    ];
    let k = 0;
    const capa = document.createElement("div");
    capa.className = "consejo";
    document.body.append(capa);
    const terminar = () => { capa.remove(); try { localStorage.setItem("whereapp.consejos", "1"); } catch {} };
    const pintar = () => {
      const p = pasos[k], el = $(p.el);
      if (!el || rutaActual !== "inicio") return terminar();
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      const abajo = r.top < innerHeight / 2;
      capa.innerHTML = `<div class="consejo-foco" style="top:${r.top - 6}px;left:${r.left - 6}px;width:${r.width + 12}px;height:${r.height + 12}px"></div>
        <div class="consejo-burbuja ${abajo ? "abajo" : "arriba"}" style="${abajo ? `top:${r.bottom + 14}px` : `bottom:${innerHeight - r.top + 14}px`}">
          <p>${esc(p.t)}</p><div class="botones"><button class="boton secundario chico" data-saltar>Saltar</button><button class="boton chico" data-sig>${k === pasos.length - 1 ? "¡Listo!" : `Siguiente (${k + 1}/${pasos.length})`}</button></div></div>`;
      $("[data-saltar]", capa).onclick = terminar;
      $("[data-sig]", capa).onclick = () => { k++; if (k >= pasos.length) terminar(); else pintar(); };
    };
    setTimeout(pintar, 700);
  }

  // ---------- Cuenta: tus datos y ajustes ----------
  function vistaCuenta() {
    const lugaresMios = favoritos.leer().length;
    $("#vista").innerHTML = `<h1 class="titulo">Cuenta</h1>
      <div class="caja perfil-cuenta"><span class="avatar">${esc(iniciales(cliente.nombre))}</span>
        <div><b>${esc(cliente.nombre)}</b><small>${cliente.cedula ? `C.I. ${esc(cliente.cedula)} · ` : ""}${esc(telBonito(cliente.telefono))}</small></div></div>
      <div class="caja opciones-cuenta">
        <button data-op="lugares">${icono("casa")}<span>Mis lugares<small>${lugaresMios ? `${lugaresMios} guardado${lugaresMios === 1 ? "" : "s"}` : "Casa, trabajo…"}</small></span>${icono("flecha")}</button>
        <button data-op="contacto">${icono("usuario")}<span>Contacto de confianza<small>${contactoSos.leer() ? esc(contactoSos.leer().nombre) : "Para avisarle de tus viajes y en un SOS"}</small></span>${icono("flecha")}</button>
        <div class="fila-op" id="op-instalar">${icono("descargar")}<span>Instalar la app</span></div>
        <a href="${esc(enlaceWhatsapp(WHATSAPP, `Hola, soy ${cliente.nombre}. Necesito ayuda con Whereapp.`))}" target="_blank" rel="noopener">${icono("chat")}<span>Ayuda por WhatsApp<small>0422-0447096</small></span>${icono("flecha")}</a>
        <a href="terminos.html">${icono("tarjeta")}<span>Términos y condiciones</span>${icono("flecha")}</a>
        <a href="privacidad.html">${icono("escudo")}<span>Privacidad y cookies</span>${icono("flecha")}</a>
        <a href="moto.html" data-modo="moto">${icono("moto")}<span>Entrar como motorizado<small>Para quienes trabajan con Whereapp</small></span>${icono("flecha")}</a>
      </div>
      <button class="boton peligro" id="salir">Salir</button>
      <button class="enlace-borrar" id="borrar-cuenta">Eliminar mi cuenta</button>`;
    const inst = botonInstalar(); $("#op-instalar").append(inst); $("#op-instalar").hidden = inst.hidden;
    $("[data-op=lugares]").onclick = () => editarLugares(() => { if (rutaActual === "cuenta") vistaCuenta(); });
    $("[data-op=contacto]").onclick = async () => { if ((await elegirContacto()) && rutaActual === "cuenta") vistaCuenta(); };
    $("#salir").onclick = () => accionSalir();
    $("#borrar-cuenta").onclick = eliminarCuenta;
  }
  // Eliminar la cuenta (lo exige Play Store): borra sus datos, sus avisos y su usuario, y lo que guardó en el teléfono.
  async function eliminarCuenta() {
    const c = carreraActual();
    if (c && c.estado !== "terminada") return aviso("Tienes una carrera en curso: termínala o cancélala antes de eliminar tu cuenta.");
    if (!confirm("¿Eliminar tu cuenta de Whereapp?\n\nSe borran tu nombre, tu teléfono y tus lugares guardados. No se puede deshacer.")) return;
    const u = auth.currentUser;
    if (!u) return;
    try {
      await deleteDoc(doc(db, "tokens", u.uid)).catch(() => {});
      await deleteDoc(doc(db, "clientes", u.uid));
    } catch (e) { console.error(e); return aviso("No se pudo eliminar. Revisa tu internet e inténtalo otra vez."); }
    try { Object.keys(localStorage).filter((k) => k.startsWith("whereapp.")).forEach((k) => localStorage.removeItem(k)); } catch {}
    try { await deleteUser(u); } catch { await signOut(auth).catch(() => {}); }
    aviso("Tu cuenta fue eliminada");
    setTimeout(() => location.replace("index.html?pasajero"), 1200);
  }
  // La pantalla se encoge de vuelta a su recuadro.
  function volverInicio() {
    if (rutaActual === "inicio") return;
    const de = seccionDe(rutaActual);
    transicionCompartida($("#vista"), () => ir("inicio", true), () => $(`.recuadro[data-seccion="${de}"]`));
  }
  function atras() {
    // Si hay una entrada propia en el historial se usa (así el "atrás" del teléfono queda en orden).
    if (history.state && history.state.seccion) history.back(); else volverInicio();
  }

  // ---------- Mercado a tu casa y Comida rápida ----------
  // Los negocios y sus productos los carga el administrador; se escuchan solo cuando el cliente entra.
  let negocios = [], productos = [], tiendaLista = false, negocioActual = null, filtroComida = null;
  function cargarTienda() {
    if (tiendaLista) return;
    tiendaLista = true;
    const repintar = () => { if (tecleando()) return; if (rutaActual === "inicio") vistaInicio(); else if (rutaActual === "mercado") vistaMercado(); else if (rutaActual === "comida") vistaComida(); else if (rutaActual === "negocio") vistaNegocio(); else if (rutaActual === "carrera" && carreraActual()?.negocio && carreraActual().estado !== "terminada" && !$(".modal") && !$(".calificar")) vistaCarrera(); };
    cancelarSubs.push(onSnapshot(query(collection(db, "negocios"), where("activo", "==", true)), (s) => {
      negocios = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.nombre).localeCompare(b.nombre));
      repintar();
    }, (e) => console.error(e)));
    cancelarSubs.push(onSnapshot(query(collection(db, "productos"), where("activo", "==", true)), (s) => {
      // Si solo cambió "vendidos" (otro cliente pidió), no se repinta: si no, la pantalla saltaba sola.
      const soloVendidos = productos.length && s.docChanges().length && s.docChanges().every((x) => {
        if (x.type !== "modified") return false;
        const viejo = productos.find((p) => p.id === x.doc.id); if (!viejo) return false;
        const nuevo = x.doc.data(); return Object.keys(nuevo).every((k) => k === "vendidos" || JSON.stringify(nuevo[k]) === JSON.stringify(viejo[k]));
      });
      productos = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.negocioActivo !== false).sort((a, b) => String(a.nombre).localeCompare(b.nombre));
      if (!soloVendidos) repintar();
    }, (e) => console.error(e)));
  }
  const cargando = () => `<div class="vacio">${icono("reloj")}Cargando…</div>`;
  const tasaHoy = () => (tarifas && tarifas.tasa > 0 ? tarifas.tasa : 0);
  const dosMonedas = (n) => conBs(n, tasaHoy());
  // Buscador de productos (por nombre, descripción, categoría o negocio) y «Lo más pedido».
  let busquedaTienda = "", categoriaActual = null;
  const coincideProducto = (p, q) => { const t = normalizar(`${p.nombre} ${p.desc || ""} ${p.categoria || ""} ${p.negocioNombre || ""}`); return normalizar(q).split(/\s+/).filter(Boolean).every((w) => t.includes(w)); };
  const masPedidos = (lista) => lista.filter((p) => Number(p.vendidos) > 0).sort((a, b) => b.vendidos - a.vendidos).slice(0, 8);
  const buscadorTienda = (ph) => `<label class="buscador-tienda">${icono("buscar")}<input id="buscar-producto" type="search" placeholder="${esc(ph)}" value="${esc(busquedaTienda)}" autocomplete="off"></label>`;
  const filaMasPedido = (lista) => lista.length ? `<div class="titulo-y"><h2>${icono("estrella")} Lo más pedido</h2></div>
    <div class="fila-productos-y">${lista.map((p) => tarjetaProducto(p, true)).join("")}</div>` : "";
  const chipsCategorias = (lista) => {
    const cats = [...new Set(lista.map((p) => String(p.categoria || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    if (categoriaActual && !cats.includes(categoriaActual)) categoriaActual = null;
    return cats.length ? `<div class="filtro-negocios categorias"><button class="${categoriaActual ? "" : "on"}" data-categoria="">Todo</button>${cats.map((c) => `<button class="${categoriaActual === c ? "on" : ""}" data-categoria="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : "";
  };
  // Al escribir solo se cambian los resultados (no toda la pantalla: así no se cierra el teclado).
  function atarBuscador(tipo, repintar) {
    const campo = $("#buscar-producto");
    if (!campo) return;
    campo.oninput = () => {
      busquedaTienda = campo.value;
      const caja = $("#resultados-tienda");
      if (!busquedaTienda.trim()) { caja.hidden = true; $("#contenido-tienda").hidden = false; return; }
      const r = productos.filter((p) => (!tipo || p.tipo === tipo) && coincideProducto(p, busquedaTienda)).slice(0, 40);
      caja.hidden = false; $("#contenido-tienda").hidden = true;
      caja.innerHTML = r.length ? `<div class="lista productos">${r.map((p) => tarjetaProducto(p, true)).join("")}</div>` : `<div class="vacio">${icono("buscar")}No encontramos «${esc(busquedaTienda.trim())}».</div>`;
      atarProductos();
    };
    $$("[data-categoria]").forEach((b) => (b.onclick = () => { categoriaActual = b.dataset.categoria || null; repintar(); }));
    if (busquedaTienda.trim()) campo.oninput();
  }
  const logoNegocio = (n, clase = "") => `<span class="logo-negocio ${clase}">${n && (n.foto || n.negocioFoto) ? `<img src="${esc(n.foto || n.negocioFoto)}" alt="">` : icono(TIPOS_NEGOCIO[n?.tipo]?.icono || "carrito")}</span>`;

  // Carrito: productos de UN negocio (un motorizado retira en un solo lugar). Se guarda en el teléfono.
  const carrito = (() => { try { return JSON.parse(localStorage.getItem("whereapp.carrito")) || { negocioId: null, items: {} }; } catch { return { negocioId: null, items: {} }; } })();
  const guardarCarrito = () => { try { localStorage.setItem("whereapp.carrito", JSON.stringify(carrito)); } catch {} };
  const itemsCarrito = () => Object.entries(carrito.items).map(([id, c]) => ({ p: productos.find((x) => x.id === id), c })).filter((x) => x.p && x.c > 0);
  function cambiarCantidad(p, delta) {
    if (delta > 0 && carrito.negocioId && carrito.negocioId !== p.negocioId && itemsCarrito().length) {
      const otro = negocios.find((n) => n.id === carrito.negocioId);
      if (!confirm(`Tu pedido actual es de ${otro ? otro.nombre : "otro negocio"}. Un motorizado retira en un solo negocio.\n\n¿Vaciarlo y empezar uno nuevo con ${p.negocioNombre}?`)) return;
      carrito.items = {};
    }
    carrito.negocioId = p.negocioId;
    carrito.items[p.id] = Math.max(0, Math.min(20, (carrito.items[p.id] || 0) + delta));
    if (!carrito.items[p.id]) delete carrito.items[p.id];
    if (!Object.keys(carrito.items).length) carrito.negocioId = null;
    guardarCarrito();
    if (delta > 0) vibrar(10);
    // Solo se actualiza lo que cambió (sin redibujar la lista, así no salta).
    $$(`[data-cant="${p.id}"]`).forEach((el) => { el.textContent = carrito.items[p.id] || 0; el.closest(".producto")?.classList.toggle("elegido", !!carrito.items[p.id]); });
    pintarBarraCarrito();
  }
  const tarjetaProducto = (p, conNegocio) => `
    <article class="producto ${carrito.items[p.id] ? "elegido" : ""}">
      <div class="foto-producto">${p.foto ? `<img src="${esc(p.foto)}" alt="" loading="lazy">` : icono(TIPOS_NEGOCIO[p.tipo]?.icono || "carrito")}</div>
      <div class="info"><b>${esc(p.nombre)}</b>${p.desc ? `<small>${esc(p.desc)}</small>` : ""}
        ${conNegocio ? `<span class="de-negocio">${logoNegocio(p, "mini")} ${esc(p.negocioNombre)}</span>` : ""}
        <span class="precio-producto">${usd(p.precio)}${tasaHoy() ? `<small>${bs(aBs(p.precio, tasaHoy()))}</small>` : ""}</span></div>
      <div class="contador-producto">
        <button class="boton secundario chico" data-menos="${p.id}" aria-label="Quitar uno">−</button>
        <b data-cant="${p.id}">${carrito.items[p.id] || 0}</b>
        <button class="boton chico" data-mas="${p.id}" aria-label="Agregar uno">+</button></div>
    </article>`;
  function atarProductos() {
    $$("[data-mas]").forEach((b) => (b.onclick = () => { const p = productos.find((x) => x.id === b.dataset.mas); if (p) cambiarCantidad(p, 1); }));
    $$("[data-menos]").forEach((b) => (b.onclick = () => { const p = productos.find((x) => x.id === b.dataset.menos); if (p) cambiarCantidad(p, -1); }));
    pintarBarraCarrito();
  }
  function pintarBarraCarrito() {
    let barra = $("#barra-carrito");
    const items = itemsCarrito();
    const enTienda = ["mercado", "comida", "negocio"].includes(rutaActual);
    if (!items.length || !enTienda) { if (barra) barra.remove(); return; }
    if (!barra) { barra = document.createElement("button"); barra.id = "barra-carrito"; barra.className = "barra-carrito"; $("#vista").append(barra); barra.onclick = irEncargo; }
    const n = negocios.find((x) => x.id === carrito.negocioId);
    const cant = items.reduce((s, x) => s + x.c, 0);
    const total = totalPedido(items.map((x) => ({ p: x.p.precio, c: x.c })));
    barra.innerHTML = `${logoNegocio(n, "mini")}<span><b>Ver pedido · ${cant} producto${cant === 1 ? "" : "s"}</b><small>${esc(n ? n.nombre : "")}</small></span><b class="total">${usd(total)}${tasaHoy() ? `<small>${bs(aBs(total, tasaHoy()))}</small>` : ""}</b>`;
  }

  function vistaMercado() {
    cargarTienda();
    const lista = negocios.filter((n) => n.tipo === "mercado");
    $("#vista").innerHTML = `<h1 class="titulo">${icono("carrito")} Mercado a tu casa</h1>
      <p class="nota">Elige un negocio, arma tu pedido y un motorizado te lo lleva. Los productos se los pagas al negocio y al motorizado solo el envío.</p>
      ${buscadorTienda("Buscar harina, arroz, refresco…")}
      <div id="resultados-tienda" hidden></div>
      <div id="contenido-tienda">${filaMasPedido(masPedidos(productos.filter((p) => p.tipo === "mercado")))}
      <div class="lista">${!tiendaLista || (!lista.length && !negocios.length && !productos.length) ? cargando() : lista.length ? lista.map((n) => `
        <article class="negocio-y">
          <button class="portada-negocio-y" data-abrir="${n.id}" aria-label="Ver productos de ${esc(n.nombre)}">
            <span class="portada-y">${n.foto ? `<img src="${esc(n.foto)}" alt="" loading="lazy">` : icono(TIPOS_NEGOCIO[n.tipo]?.icono || "carrito")}</span>
            ${logoNegocio(n, "sobre")}
            <span class="datos-negocio-y"><b>${esc(n.nombre)}</b><small>${productos.filter((p) => p.negocioId === n.id).length} productos · ${esc(n.dir || "")}</small></span></button>
          <a class="llamar-y" href="tel:${esc(n.telefono)}" aria-label="Llamar">${icono("telefono")}</a>
        </article>`).join("") : `<div class="vacio">${icono("carrito")}Pronto habrá negocios aquí.</div>`}</div></div>`;
    atarBuscador("mercado", vistaMercado);
    atarProductos();
    $$("[data-abrir]").forEach((b) => (b.onclick = () => {
      negocioActual = negocios.find((n) => n.id === b.dataset.abrir);
      transicionCompartida(b.closest("article"), () => ir("negocio", true), () => $("#vista"));
    }));
    pintarBarraCarrito();
  }
  function vistaNegocio() {
    cargarTienda();
    const n = negocioActual && (negocios.find((x) => x.id === negocioActual.id) || negocioActual);
    if (!n) return ir("mercado");
    negocioActual = n;
    const todos = productos.filter((p) => p.negocioId === n.id);
    const cats = chipsCategorias(todos);
    const lista = todos.filter((p) => !categoriaActual || p.categoria === categoriaActual);
    const tipo = TIPOS_NEGOCIO[n.tipo] || TIPOS_NEGOCIO.mercado;
    $("#vista").innerHTML = `<button class="boton secundario chico" id="volver-tienda" style="margin-top:16px">${icono("flecha", "girada")} ${esc(tipo.t)}</button>
      <div class="cabeza-negocio-y">
        <span class="portada-y">${n.foto ? `<img src="${esc(n.foto)}" alt="">` : icono(tipo.icono)}</span>
        ${logoNegocio(n, "sobre")}
        <div class="datos-cabeza-y"><h1>${esc(n.nombre)}</h1><p>${icono("pin")} ${esc(n.dir || "")}${n.rif ? ` · RIF ${esc(n.rif)}` : ""}</p>
          <a class="boton secundario chico" href="tel:${esc(n.telefono)}">${icono("telefono")} Llamar al negocio</a></div></div>
      ${n.pagoMovil && n.pagoMovil.telefono ? `<p class="nota">${icono("telefono")} Acepta pago móvil: ${esc(n.pagoMovil.banco || "")}</p>` : ""}
      ${cats}
      <div class="lista productos">${lista.length ? lista.map((p) => tarjetaProducto(p, false)).join("") : `<div class="vacio">${icono("carrito")}Este negocio todavía no tiene productos.</div>`}</div>`;
    $("#volver-tienda").onclick = () => ir(n.tipo === "comida" ? "comida" : "mercado");
    $$("[data-categoria]").forEach((b) => (b.onclick = () => { categoriaActual = b.dataset.categoria || null; vistaNegocio(); }));
    atarProductos();
  }
  function vistaComida() {
    cargarTienda();
    const conComida = negocios.filter((n) => n.tipo === "comida");
    if (filtroComida && !conComida.some((n) => n.id === filtroComida)) filtroComida = null;
    const deNegocio = productos.filter((p) => p.tipo === "comida" && (!filtroComida || p.negocioId === filtroComida));
    const cats = chipsCategorias(deNegocio);
    const lista = deNegocio.filter((p) => !categoriaActual || p.categoria === categoriaActual);
    $("#vista").innerHTML = `<h1 class="titulo">${icono("comida")} Comida rápida</h1>
      <p class="nota">Elige tu comida, un motorizado la retira en el negocio y te la lleva. La comida se la pagas al negocio y al motorizado solo el envío.</p>
      ${buscadorTienda("Buscar hamburguesa, pizza, perro…")}
      <div id="resultados-tienda" hidden></div>
      <div id="contenido-tienda">${filtroComida || categoriaActual ? "" : filaMasPedido(masPedidos(productos.filter((p) => p.tipo === "comida")))}
      ${conComida.length > 1 ? `<div class="filtro-negocios"><button class="${filtroComida ? "" : "on"}" data-filtro="">Todos</button>${conComida.map((n) => `<button class="${filtroComida === n.id ? "on" : ""}" data-filtro="${n.id}">${logoNegocio(n, "mini")} ${esc(n.nombre)}</button>`).join("")}</div>` : ""}
      ${cats}
      <div class="lista productos">${!tiendaLista ? cargando() : lista.length ? lista.map((p) => tarjetaProducto(p, true)).join("") : `<div class="vacio">${icono("comida")}Pronto habrá comida aquí.</div>`}</div></div>`;
    $$("[data-filtro]").forEach((b) => (b.onclick = () => { filtroComida = b.dataset.filtro || null; vistaComida(); }));
    atarBuscador("comida", vistaComida);
    atarProductos();
  }

  // Del carrito a la pantalla de entrega: A = el negocio (fijo), B = donde el cliente lo quiere. Envío por kilómetros.
  function irEncargo() {
    const items = itemsCarrito();
    const n = negocios.find((x) => x.id === carrito.negocioId);
    if (!items.length || !n) return;
    if (!n.ubicacion) return aviso("Este negocio aún no tiene ubicación. Llámalo para pedir.");
    if (carreraActual()) return aviso("Ya tienes una carrera o pedido en curso");
    const volverA = n.tipo === "comida" ? "comida" : "mercado";
    Object.assign(pedido, {
      tipo: "delivery", puntos: [L.latLng(n.ubicacion.lat, n.ubicacion.lng)], refs: [`${n.nombre} — ${n.dir || ""}`.slice(0, 200)], retorno: false, agregando: false,
      km: null, linea: null, para: null, oferta: null, ofertaBs: null, ofertaTocada: false, paradaPendiente: false,
      negocio: { id: n.id, nombre: n.nombre, telefono: n.telefono, dir: n.dir || "" }, negocioFoto: n.foto || null,
      items: items.map((x) => ({ id: x.p.id, n: x.p.nombre, p: x.p.precio, c: x.c })), volverA,
    });
    pedido.nota = resumenPedido(pedido.items).slice(0, 300);
    ir("encargo");
  }
  function limpiarEncargo() {
    Object.assign(pedido, { tipo: SERVICIOS[0], puntos: [], refs: [], km: null, linea: null, nota: "", negocio: null, negocioFoto: null, items: null, volverA: null, yoIntentado: false });
  }

  // ---------- Pedir carrera: A, paradas y B en el mismo mapa ----------
  const letraPunto = (i, n) => (i === 0 ? "A" : i === n - 1 && n > 1 ? "B" : String(i));
  const clasePunto = (i, n) => (i === 0 ? "letra-a" : i === n - 1 && n > 1 ? "letra-b" : "letra-p");
  const iconoPunto = (i, n) => (i === 0 ? ICONOS.origen : i === n - 1 && n > 1 ? ICONOS.destino : ICONOS.parada(i));

  function vistaPedir() {
    // Destino elegido desde el inicio (Casa, Trabajo o un viaje reciente): se pone como B apenas hay A.
    if (pedido.destinoPendiente) {
      if (pedido.puntos.length >= 2 || rutaActual === "encargo") pedido.destinoPendiente = null;
      else if (pedido.puntos.length === 1) {
        const d = pedido.destinoPendiente;
        pedido.destinoPendiente = null;
        pedido.puntos.push(L.latLng(d.lat, d.lng)); pedido.refs.push(d.n); pedido.km = null;
        recalcular().then(() => { if (enPedido() && !$(".selector")) vistaPedir(); });
      }
    }
    const activa = carreraActual();
    const n = pedido.puntos.length;
    const pub = publicando();
    const enc = rutaActual === "encargo";   // pedido de un negocio: A es el negocio, B donde lo entregan
    // Al redibujar (agregar parada, elegir un lugar…) se reusa el mapa chiquito: así no parpadea ni recarga.
    const mapaViejo = mapa && mapa._dePedido && $("#abrir-mapa");
    const scroll = window.scrollY;
    $("#vista").innerHTML = `
      ${esperandoSenal ? `<div class="banner-aviso sin-senal">${icono("alerta")}<span><b>Sin señal: tu pedido está en espera.</b> Se envía solo apenas vuelva la conexión. <button class="enlace" id="cancelar-espera">No enviarlo</button></span></div>` : ""}
      ${enc ? `<button class="boton secundario chico" id="volver-encargo" style="margin-top:16px">${icono("flecha", "girada")} Seguir comprando</button>
        <h1 class="titulo">¿Dónde te lo llevamos?</h1>
        <article class="tarjeta tarjeta-negocio resumen-encargo">${logoNegocio({ foto: pedido.negocioFoto, tipo: pedido.volverA === "comida" ? "comida" : "mercado" }, "grande")}
          <div class="info"><h3>${esc(pedido.negocio.nombre)}</h3>
            <ul class="items-pedido">${pedido.items.map((x) => `<li><b>${x.c} ×</b> ${esc(x.n)} <span>${usd(x.p * x.c)}</span></li>`).join("")}</ul>
            <p class="total-productos">Productos: <b>${dosMonedas(totalPedido(pedido.items))}</b> <small>(se los pagas al negocio${negocioPm(pedido.negocio.id) ? " por pago móvil" : ""})</small></p></div></article>
        <p class="nota">El punto <b>A</b> es el negocio. Marca el punto <b>B</b>: donde quieres recibirlo. El envío se calcula por kilómetros.</p>`
      : rutaActual === "viaje" || pub ? `<div class="asa-y"></div><h1 class="titulo">¿A dónde vas?</h1>
        <div class="segmento" id="modo-precio" data-activo="${pub ? "publicar" : "viaje"}">
          <button data-m="viaje" class="${pub ? "" : "activo"}">Precio normal</button><button data-m="publicar" class="${pub ? "activo" : ""}">Ofertar mi precio</button></div>
        <p class="nota">${pub ? "Pon cuánto quieres pagar: los motorizados de turno aceptan o te hacen otra oferta." : "Precio por kilómetro: el primer motorizado de turno que acepte te busca."}</p>`
      : `<button class="boton secundario chico" id="volver" style="margin-top:16px">${icono("flecha", "girada")} Motorizados</button>
      <h1 class="titulo">¿A dónde vamos?</h1>`}
      ${descuento(tarifas) ? `<div class="banner-descuento">${icono("dinero")}<span><b>¡50% de descuento en todas las carreras!</b>${esc(descuento(tarifas).motivo)}</span></div>` : ""}
      ${SERVICIOS.length > 1 ? `<div class="segmento" id="tipo">
        <button data-t="delivery">${icono("paquete")} Delivery</button><button data-t="mototaxi">${icono("moto")} Mototaxi</button>
      </div>` : ""}
      ${pedido.para ? `<div class="para pildora">Para: ${esc(pedido.para.nombre)} <button id="quitar-para" aria-label="Quitar">${icono("cerrar")}</button></div>` : ""}
      <button class="vista-mapa" id="abrir-mapa" aria-label="Abrir el mapa para elegir los puntos">
        <div class="mapa mini" id="mapa"></div>
        <span class="vista-mapa-boton">${icono("pin")} ${n < 2 ? "Toca para elegir en el mapa" : "Editar en el mapa"}</span>
      </button>
      <div class="paradas" id="paradas"></div>
      ${n >= 2 && !enc ? `<div class="botones">
        <button class="boton secundario" id="agregar">${icono("mas")} Agregar parada</button>
        <label class="opcion interruptor"><input type="checkbox" id="retorno" ${pedido.retorno ? "checked" : ""}><span>Ida y vuelta</span></label>
      </div>` : ""}
      ${n >= 3 && !pedido.paradaPendiente ? `<p class="nota ayuda-orden">${icono("agarrar")} Mantén y arrastra la letra de una parada para cambiar el orden de la ruta.</p>` : ""}
      ${n >= 4 && !pedido.paradaPendiente ? `<button class="boton secundario chico" id="ordenar">${icono("ruta")} Ordenar por la ruta más corta</button>` : ""}
      <div class="precio-caja" id="precio"></div>
      ${pub ? "" : pedido.codigo ? `<div class="codigo-promo"><span class="pildora ok">${icono("dinero")} Código ${esc(pedido.codigo.c)} · ${pedido.codigo.pct}% de descuento</span><button class="quitar" id="quitar-codigo" aria-label="Quitar el código">${icono("cerrar")}</button></div>`
        : `<details class="codigo-promo" id="caja-codigo"><summary>${icono("dinero")} ¿Tienes un código de descuento?</summary>
          <div class="fila-codigo"><input id="codigo" maxlength="20" autocapitalize="characters" autocomplete="off" placeholder="Ej.: MOJAN10"><button class="boton chico" id="aplicar-codigo">Aplicar</button></div></details>`}
      <div class="caja-pago">
        <label>¿Cómo vas a pagar?</label>
        <div class="formas-pago">${Object.entries(FORMAS_PAGO).map(([k, f]) => `<button type="button" data-pago="${k}" class="${pedido.formaPago === k ? "on" : ""}">${icono(f.icono)}<span>${f.t}</span></button>`).join("")}</div>
        <small class="nota" id="nota-pago"></small>
      </div>
      ${pub ? `<div class="oferta" id="caja-oferta">
        <label for="oferta">¿Cuánto quieres pagar?</label>
        <div class="campo-oferta">
          <button class="boton secundario chico" data-sumar="-0.25" aria-label="Bajar">−</button>
          <span id="moneda-oferta">$</span><input id="oferta" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00">
          <button class="boton secundario chico" data-sumar="0.25" aria-label="Subir">+</button>
        </div>
        <small class="nota" id="nota-oferta"></small>
      </div>` : ""}
      <div id="caja-nota"><label for="nota">¿Qué hay que llevar?</label>
      <textarea id="nota" placeholder="Ej.: una pizza de la pizzería…, un sobre, unas compras">${esc(pedido.nota)}</textarea></div>
      <button class="boton" id="pedir" ${activa ? "disabled" : ""}>${enc ? `${icono("moto")} Pedir el envío` : pedido.para ? `Pedir a ${esc(pedido.para.nombre)}` : rutaActual === "viaje" ? `${icono("moto")} Pedir mototaxi` : "Pedir a todos los motorizados"}</button>
      ${activa ? `<p class="nota">Ya tienes una carrera en curso. Mírala en "Mi carrera".</p>` : ""}
      ${pub ? htmlAnuncio() : ""}`;
    if (pub) atarAnuncios();

    // Vista previa quieta: tocarla abre el mapa en pantalla completa.
    if (mapaViejo) {
      $("#abrir-mapa").replaceWith(mapaViejo);
      $(".vista-mapa-boton", mapaViejo).innerHTML = `${icono("pin")} ${n < 2 ? "Toca para elegir en el mapa" : "Editar en el mapa"}`;
      mapa._capaPedido.clearLayers();
      dibujarRecorrido(mapa, mapa._capaPedido, false);
      encuadrar(mapa, true);
      window.scrollTo(0, scroll);
    } else {
      if (mapa) { mapa.remove(); mapa = null; }
      mapa = nuevoMapa("mapa", "mini");
      mapa._dePedido = true;
      mapa._capaPedido = L.layerGroup().addTo(mapa);
      dibujarRecorrido(mapa, mapa._capaPedido, false);
      encuadrar(mapa);
    }

    const t = tarifas[pedido.tipo];
    const extras = recargos(tarifas);
    $("#precio").innerHTML = (pedido.km != null && n >= 2
      ? `<span>${resumenRecorrido()}</span><b>${descuento(tarifas) || pedido.codigo ? `<s class="tachado">${usd(precioLleno(tarifas, pedido.tipo, pedido.km))}</s>` : ""}<span class="monto">${usd(precioPedido())}</span>${tarifas.tasa > 0 ? `<small class="en-bs">${bs(aBs(precioPedido(), tarifas.tasa))}</small>` : ""}</b>`
      : n >= 2 ? `<span>${icono("ruta")} Calculando el precio…</span><span class="calculando"></span>`
      : `<span>${usd(t.base)} + ${usd(t.porKm)} por km</span><span class="nota">Marca A y B</span>`)
      + (extras.length ? `<small class="recargo">${icono(extras.some((x) => /lluvia/i.test(x.nombre)) ? "lluvia" : "luna")} Incluye ${extras.map((x) => `${x.nombre.toLowerCase()} (+${usd(x.monto)})`).join(" y ")}</small>` : "");
    // El precio "cuenta" hasta su valor cuando cambia.
    const monto = $("#precio .monto");
    if (monto) { const v = precioPedido(); monto.dataset.valor = ultimoPrecio; contar(monto, v, usd); ultimoPrecio = v; }
    if (pub) $("#precio").hidden = true;   // al publicar, el precio lo pone el cliente (abajo se muestra el sugerido)
    else if ($("#pedir") && !activa && pedido.km != null && n >= 2) $("#pedir").insertAdjacentHTML("beforeend", ` <span class="precio-boton">· ${usd(precioPedido())}</span>`);
    if ($("#pedir")) $("#pedir").classList.toggle("sin-fijar", n < 2);   // sin A y B todavía no sirve: no tapa nada
    if (bloqueado) $("#pedir").outerHTML = `<p class="pildora mal" style="margin-top:14px">${esc(textoBloqueo())}</p>`;
    $$("#tipo button").forEach((b) => b.classList.toggle("activo", b.dataset.t === pedido.tipo));
    if ($("#tipo")) $("#tipo").dataset.activo = pedido.tipo;
    $("#caja-nota").hidden = pedido.tipo === "mototaxi" || enc;
    $$("#modo-precio button").forEach((b) => (b.onclick = () => { if (b.dataset.m !== rutaActual) ir(b.dataset.m, true); }));
    if ($("#volver-encargo")) $("#volver-encargo").onclick = () => { const n = negocios.find((x) => x.id === pedido.negocio.id); if (pedido.volverA === "mercado" && n) { negocioActual = n; ir("negocio"); } else ir(pedido.volverA || "comida"); };
    // Solo si sigue en esta pantalla (el GPS o la ruta pueden responder cuando ya cambió de pestaña).
    pintarListaPuntos(() => { if (enPedido() && !$(".selector")) vistaPedir(); });

    $("#abrir-mapa").onclick = () => abrirSelector();
    if ($("#agregar")) $("#agregar").onclick = () => {
      pedido.paradaPendiente = true; pedido.filaNueva = "P";
      vistaPedir();
      const campo = $("[data-nuevo=P]");
      if (campo) { campo.focus({ preventScroll: true }); campo.closest(".parada-fila").scrollIntoView({ behavior: "smooth", block: "center" }); }
    };
    if ($("#agregar")) $("#agregar").disabled = pedido.paradaPendiente || n >= MAX_PUNTOS;
    if ($("#ordenar")) $("#ordenar").onclick = () => ordenarParadas(() => vistaPedir());
    if ($("#retorno")) $("#retorno").onchange = async (e) => { pedido.retorno = e.target.checked; await recalcular(); if (enPedido() && !$(".selector")) vistaPedir(); };
    $$("#tipo button").forEach((b) => (b.onclick = () => { pedido.tipo = b.dataset.t; vistaPedir(); }));
    const nota = $("#nota");
    if (nota) nota.addEventListener("input", (e) => { pedido.nota = e.target.value; });
    if ($("#volver")) $("#volver").onclick = () => ir("motorizados");
    // Forma de pago: se recuerda en el teléfono para la próxima vez.
    const pintarPago = () => {
      const monto = pub ? pedido.oferta : n >= 2 && pedido.km != null ? precioPedido() : null;
      const f = pedido.formaPago;
      const enBs = f === "bs" || f === "pagomovil";
      let texto = !enBs ? "Pagas en dólares en efectivo al llegar."
        : tarifas.tasa > 0 ? `${monto ? `Pagarás ${bs(aBs(monto, tarifas.tasa))}. ` : ""}Tasa: ${bs(tarifas.tasa)} por $1.`
        : "El monto en Bs se calcula con la tasa del día.";
      if (f === "pagomovil") {
        const m = pedido.para && motos.find((x) => x.id === pedido.para.id);
        texto += m && !(m.pagoMovil && m.pagoMovil.telefono)
          ? " Este motorizado aún no registró su pago móvil: pídele los datos por el chat."
          : " Cuando acepten tu carrera verás los datos del pago móvil del motorizado.";
      }
      $("#nota-pago").textContent = texto;
    };
    $$("[data-pago]").forEach((b) => (b.onclick = () => {
      pedido.formaPago = b.dataset.pago;
      try { localStorage.setItem("whereapp.pago", pedido.formaPago); } catch {}
      $$("[data-pago]").forEach((x) => x.classList.toggle("on", x === b));
      if (pub) vistaPedir(); else pintarPago();
    }));
    pintarPago();
    if (pub) {
      // Precio que pone el cliente: arranca con el sugerido por distancia y se puede cambiar libremente.
      // Si paga en Bs o Pago móvil (y hay tasa), lo escribe directamente en bolívares.
      const tasa = tarifas.tasa > 0 ? tarifas.tasa : 0;
      const enBs = !!tasa && (pedido.formaPago === "bs" || pedido.formaPago === "pagomovil");
      const moneda = (v) => (enBs ? bs(v) : usd(v));
      const paso = enBs ? Math.max(1, Math.round(tasa * 0.25)) : 0.25;
      $("#moneda-oferta").textContent = enBs ? "Bs" : "$";
      $("label[for=oferta]").textContent = enBs ? "¿Cuántos bolívares quieres pagar?" : "¿Cuánto quieres pagar?";
      const sugerido = n >= 2 && pedido.km != null ? precio(tarifas, pedido.tipo, pedido.km) : null;
      const campo = $("#oferta");
      // Acepta "1.500,50", "1500,50" o "37.23".
      const valor = () => {
        const t = String(campo.value).trim().replace(/[^\d.,]/g, "");
        const v = t.includes(",") ? parseFloat(t.replace(/\./g, "").replace(",", ".")) : /^\d+\.\d{1,2}$/.test(t) ? parseFloat(t) : parseFloat(t.replace(/\./g, ""));
        return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
      };
      const escribir = (v) => (v == null ? "" : enBs ? v.toFixed(2).replace(".", ",") : v.toFixed(2));
      // pedido.oferta siempre en $; pedido.ofertaBs guarda el monto exacto si se escribió en Bs.
      const fijar = (v) => {
        if (enBs) { pedido.ofertaBs = v; pedido.oferta = v ? Math.round((v / tasa) * 100) / 100 : null; }
        else { pedido.oferta = v; pedido.ofertaBs = null; }
      };
      const mostrado = () => (enBs ? pedido.ofertaBs ?? (pedido.oferta != null ? aBs(pedido.oferta, tasa) : null) : pedido.oferta);
      const pintarOferta = () => {
        const v = valor();
        const b = $("#pedir");
        if (b) b.innerHTML = v ? `${icono("dinero")} Publicar por ${moneda(v)}` : "Publicar carrera";
        const equivale = v ? (enBs ? `Son ${usd(pedido.oferta)}. ` : tasa ? `Son ${bs(aBs(v, tasa))}. ` : "") : "";
        $("#nota-oferta").textContent = equivale + (sugerido == null ? "Marca A y B para ver el precio sugerido."
          : `Precio sugerido${descuento(tarifas) ? " con 50% de descuento" : " por distancia"}: ${enBs ? bs(aBs(sugerido, tasa)) : usd(sugerido)}.${descuento(tarifas) ? ` (Antes ${enBs ? bs(aBs(precioLleno(tarifas, pedido.tipo, pedido.km), tasa)) : usd(precioLleno(tarifas, pedido.tipo, pedido.km))}.)` : ""}${pedido.oferta && pedido.oferta < sugerido ? " Con menos dinero puede tardar más en aceptarse." : ""}`);
        if ($("#nota-pago")) pintarPago();
      };
      if (!pedido.ofertaTocada && sugerido != null) { pedido.oferta = sugerido; pedido.ofertaBs = null; }
      // Si escribió el monto en Bs y cambió la tasa, el equivalente en $ se recalcula.
      else if (enBs && pedido.ofertaBs != null && tasa > 0) pedido.oferta = Math.round((pedido.ofertaBs / tasa) * 100) / 100;
      const inicial = mostrado();
      campo.value = escribir(inicial);
      campo.addEventListener("input", () => { fijar(valor()); pedido.ofertaTocada = true; pintarOferta(); });
      $$("[data-sumar]").forEach((b) => (b.onclick = () => {
        pedido.ofertaTocada = true;
        const sube = Number(b.dataset.sumar) > 0 ? paso : -paso;
        fijar(Math.max(paso, Math.round(((valor() || 0) + sube) * 100) / 100));
        campo.value = escribir(mostrado()); pintarOferta();
      }));
      pintarOferta();
    }
    if ($("#aplicar-codigo")) $("#aplicar-codigo").onclick = () => aplicarCodigo($("#codigo").value);
    if ($("#codigo")) $("#codigo").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); aplicarCodigo($("#codigo").value); } });
    if ($("#quitar-codigo")) $("#quitar-codigo").onclick = () => { pedido.codigo = null; vistaPedir(); };
    const quitar = $("#quitar-para");
    if (quitar) quitar.onclick = () => { pedido.para = null; ir("motorizados"); };
    if ($("#pedir")) $("#pedir").onclick = () => enviarPedido();
    if (esperandoSenal && $("#pedir")) { $("#pedir").disabled = true; $("#pedir").innerHTML = `${icono("reloj")} Esperando señal…`; }
    if ($("#cancelar-espera")) $("#cancelar-espera").onclick = () => { esperandoSenal = false; vistaPedir(); };
    // Lugares para las sugerencias.
    if (!lugares) cargarLugares().then((l) => { lugares = l; }).catch(() => {});
    // Tu ubicación se pone sola como punto A.
    if (n === 0 && !activa && !bloqueado && !pedido.yoIntentado && navigator.geolocation) {
      pedido.yoIntentado = true; pedido.buscandoA = true;
      const quitarAviso = () => {
        pedido.buscandoA = false;
        const el = $("[data-nuevo=A]"); if (el) el.placeholder = "¿Dónde te buscan? Escribe un lugar…";
        const b = $("[data-activar-ubicacion]"); if (b) { b.disabled = false; b.innerHTML = `${icono("ubicarme")} Activar mi ubicación`; }
      };
      navigator.geolocation.getCurrentPosition((p) => {
        quitarAviso();
        const aqui = L.latLng(p.coords.latitude, p.coords.longitude);
        const escribiendo = $("[data-nuevo=A]") && $("[data-nuevo=A]").value.trim();
        if (pedido.puntos.length || escribiendo || !enZona(aqui)) return;
        pedido.puntos.push(aqui); pedido.refs.push("Mi ubicación actual");
        if (enPedido() && !$(".selector") && !tecleando()) { vistaPedir(); setTimeout(() => $("[data-nuevo=B]")?.focus(), 60); }
        else if (enPedido() && !$(".selector")) {
          // Estaba escribiendo otra cosa: se pone A sin moverle el teclado; la lista se actualiza al terminar.
          $("#vista").addEventListener("focusout", () => setTimeout(() => { if (enPedido() && !$(".selector") && !tecleando()) vistaPedir(); }, 200), { once: true });
        }
      }, quitarAviso, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    }
  }

  // Precio normal del viaje: con código de promoción si se aplicó uno (si no, el de siempre, con el 50% si está activo).
  // Igual que al enviar: si el 50% del admin es mejor que el código, vale el 50%.
  const codigoVale = () => pedido.codigo && !(descuento(tarifas) && pedido.codigo.pct <= 50);
  const precioPedido = () => (codigoVale() ? precioCodigo(tarifas, pedido.tipo, pedido.km, pedido.codigo.pct) : precio(tarifas, pedido.tipo, pedido.km));
  async function aplicarCodigo(texto) {
    const c = String(texto || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c.length < 3) return aviso("Escribe el código");
    const d = await getDoc(doc(db, "codigos", c)).catch(() => null);
    const x = d && d.exists() ? d.data() : null;
    if (!x || x.activo !== true || !(fecha(x.vence) > new Date()) || !(x.pct > 0)) return aviso("Ese código no existe o ya venció");
    if (descuento(tarifas) && x.pct <= 50) return aviso("Ya tienes 50% de descuento: es mejor que ese código");
    pedido.codigo = { c, pct: x.pct };
    vibrar(15); aviso(`¡Código aplicado! ${x.pct}% de descuento`);
    if (enPedido()) vistaPedir();
  }
  const resumenRecorrido = () => {
    const n = pedido.puntos.length;
    return `${pedido.km.toFixed(1)} km${n > 2 ? ` · ${n - 2} parada${n > 3 ? "s" : ""}` : ""}${pedido.retorno ? " · ida y vuelta" : ""}`;
  };

  function encuadrar(m, animar = false) {
    if (pedido.puntos.length >= 2) m.fitBounds(L.latLngBounds(pedido.puntos).pad(0.3), { animate: animar, duration: 0.5 });
    else if (pedido.puntos.length === 1) m.setView(pedido.puntos[0], 16, { animate: animar });
  }

  // Marcadores y línea del recorrido en un mapa (arrastrables en el mapa completo).
  function dibujarRecorrido(m, capa, editable, alMover, { oculto = null, alTocar = null } = {}) {
    capa.clearLayers();
    const n = pedido.puntos.length;
    pedido.puntos.forEach((p, i) => {
      if (i === oculto) return;   // el punto que se está moviendo con la mira no se dibuja dos veces
      // autoPan: al llevar el punto al borde de la pantalla, el mapa se desliza con él (si no, con zoom quedaba "trabado").
      const marca = L.marker(p, { icon: iconoPunto(i, n), draggable: editable, autoPan: editable, autoPanPadding: L.point(60, 90), autoPanSpeed: 12, zIndexOffset: 800 }).addTo(capa);
      if (editable) marca.on("dragend", (e) => { pedido.puntos[i] = e.target.getLatLng(); alMover && alMover(); });
      if (alTocar) marca.on("click", () => alTocar(i));
    });
    if (pedido.linea && n >= 2) {
      const pl = L.polyline(pedido.linea, { color: colorMarca(), weight: 5, opacity: .75 }).addTo(capa);
      dibujarLinea(pl, pedido.linea.length + ":" + pedido.linea[0] + ":" + pedido.linea[pedido.linea.length - 1]);
    }
  }

  let vueltaRuta = 0;
  async function recalcular() {
    pedido.km = null; pedido.linea = null;
    if (pedido.puntos.length < 2) return;
    const mia = ++vueltaRuta;
    const r = await ruta([...pedido.puntos, ...(pedido.retorno ? [pedido.puntos[0]] : [])]);
    if (mia !== vueltaRuta) return;
    pedido.km = r.km; pedido.linea = r.linea;
  }

  // Mis lugares (Mi casa, Trabajo, casa de un amigo…), guardados en este teléfono.
  const TIPOS_MIOS = {
    casa: { nombre: "Mi casa", icono: "casa", color: "#1d4ed8", sugerido: "Mi casa" },
    trabajo: { nombre: "Trabajo", icono: "trabajo", color: "#0ea5e9", sugerido: "Trabajo" },
    amigo: { nombre: "Familia o amigo", icono: "amigos", color: "#1d4ed8", sugerido: "Casa de " },
    otro: { nombre: "Otro", icono: "favorito", color: "#f59e0b", sugerido: "" },
  };
  const tipoMio = (f) => TIPOS_MIOS[f.tipo] || TIPOS_MIOS.otro;
  const favoritos = {
    leer() { try { return JSON.parse(localStorage.getItem("whereapp.favoritos")) || []; } catch { return []; } },
    guardar(l) { try { localStorage.setItem("whereapp.favoritos", JSON.stringify(l.slice(0, 20))); } catch {} },
  };
  const mismoSitio = (f, p) => Math.abs(f.lat - p.lat) < 1e-5 && Math.abs(f.lng - p.lng) < 1e-5;
  const esFavorito = (p) => favoritos.leer().some((f) => mismoSitio(f, p));
  const iconoMio = (f) => L.divIcon({ className: "", html: `<div class="mi-lugar" style="background:${tipoMio(f).color}">${icono(tipoMio(f).icono)}</div>`, iconSize: [32, 32], iconAnchor: [16, 37] });

  // Ventana para guardar un lugar: se elige el tipo y se le pone nombre.
  function guardarLugar(p, sugerido = "") {
    return new Promise((resolver) => {
      const fondo = document.createElement("div");
      fondo.className = "modal";
      let tipo = "casa";
      fondo.innerHTML = `<div class="ventana"><h2>Guardar en mis lugares</h2>
        <div class="tipos-lugar">${Object.entries(TIPOS_MIOS).map(([k, t]) => `<button class="tipo-lugar ${k === tipo ? "on" : ""}" data-tipo="${k}"><span style="background:${t.color}">${icono(t.icono)}</span>${esc(t.nombre)}</button>`).join("")}</div>
        <input id="nombre-lugar" maxlength="40" placeholder="Nombre del lugar">
        <button class="boton" data-ok>Guardar</button>
        <button class="boton secundario" data-no>Cancelar</button></div>`;
      document.body.append(fondo);
      const campo = $("#nombre-lugar", fondo);
      const usados = new Set(Object.values(TIPOS_MIOS).map((t) => t.sugerido));
      campo.value = sugerido && !usados.has(sugerido) ? sugerido : TIPOS_MIOS.casa.sugerido;
      $$("[data-tipo]", fondo).forEach((b) => (b.onclick = () => {
        tipo = b.dataset.tipo;
        $$("[data-tipo]", fondo).forEach((x) => x.classList.toggle("on", x === b));
        if (!campo.value.trim() || usados.has(campo.value)) campo.value = TIPOS_MIOS[tipo].sugerido;
        campo.focus();
        campo.setSelectionRange(campo.value.length, campo.value.length);
      }));
      const cerrar = (v) => { fondo.remove(); resolver(v); };
      $("[data-no]", fondo).onclick = () => cerrar(null);
      $("[data-ok]", fondo).onclick = () => {
        const n = campo.value.trim();
        if (!n || n === "Casa de") return aviso("Escribe el nombre del lugar");
        const lugar = { n: n.slice(0, 40), tipo, lat: p.lat, lng: p.lng };
        favoritos.guardar([lugar, ...favoritos.leer().filter((f) => !mismoSitio(f, p))]);
        aviso(`«${lugar.n}» guardado en tus lugares`);
        cerrar(lugar);
      };
    });
  }

  // Ventana para ver y borrar los lugares guardados.
  function editarLugares(alCambiar, alMover) {
    const fondo = document.createElement("div");
    fondo.className = "modal";
    const pintar = () => {
      const lista = favoritos.leer();
      fondo.innerHTML = `<div class="ventana"><h2>Mis lugares</h2>
        <div class="lista-mis-lugares">${lista.map((f, i) => `<div class="fila-mi-lugar"><span class="punto-tipo" style="background:${tipoMio(f).color}">${icono(tipoMio(f).icono)}</span><b>${esc(f.n)}</b>
          ${alMover ? `<button class="quitar" data-mover="${i}" aria-label="Ajustar ubicación">${icono("pin")}</button>` : ""}
          <button class="quitar" data-borrar="${i}" aria-label="Borrar">${icono("basura")}</button></div>`).join("") || `<p class="nota">No tienes lugares guardados.</p>`}</div>
        <button class="boton" data-no>Listo</button></div>`;
      $("[data-no]", fondo).onclick = () => { fondo.remove(); alCambiar(); };
      $$("[data-mover]", fondo).forEach((b) => (b.onclick = () => { fondo.remove(); alMover(Number(b.dataset.mover)); }));
      $$("[data-borrar]", fondo).forEach((b) => (b.onclick = () => {
        const l = favoritos.leer(); const [quitado] = l.splice(Number(b.dataset.borrar), 1);
        favoritos.guardar(l); aviso(`«${quitado.n}» borrado`); pintar();
      }));
    };
    document.body.append(fondo);
    pintar();
  }

  async function alternarFavorito(i) {
    const p = pedido.puntos[i];
    if (esFavorito(p)) {
      favoritos.guardar(favoritos.leer().filter((f) => !mismoSitio(f, p)));
      aviso("Quitado de tus lugares");
    } else await guardarLugar(p, pedido.refs[i] || "");
  }

  // Lista de puntos con su referencia escrita (se puede quitar cada uno menos A).
  // Casillas de A, paradas y B. Se escriben directo: mientras escribes salen lugares sugeridos y al tocar uno
  // queda marcado (no hace falta abrir el mapa). La fila "pendiente" es el próximo punto que falta.
  const enZona = (p) => Math.abs(p.lat - CENTRO[0]) < 0.15 && Math.abs(p.lng - CENTRO[1]) < 0.15;
  function filasPuntos() {
    const n = pedido.puntos.length;
    const filas = pedido.puntos.map((p, i) => ({ i, p }));
    if (n === 0) filas.push({ pendiente: "A", pos: 0 }, { pendiente: "B", pos: 1, bloqueada: true });
    else if (n === 1) filas.push({ pendiente: "B", pos: 1 });
    else if (pedido.paradaPendiente) filas.splice(n - 1, 0, { pendiente: "P", pos: n - 1 });
    return filas;
  }
  function pintarListaPuntos(alCambiar) {
    const n = pedido.puntos.length;
    const total = n < 2 ? 2 : n + (pedido.paradaPendiente ? 1 : 0);
    $("#paradas").innerHTML = filasPuntos().map((f, k) => {
      if (f.pendiente) {
        const letra = f.pendiente === "P" ? String(f.pos) : f.pendiente;
        const clase = f.pendiente === "A" ? "letra-a" : f.pendiente === "B" ? "letra-b" : "letra-p";
        const ph = f.pendiente === "A" ? (pedido.buscandoA ? "Buscando tu ubicación…" : "¿Dónde te buscan? Escribe un lugar…")
          : f.pendiente === "B" ? (f.bloqueada ? (pedido.destinoPendiente ? `Destino: ${pedido.destinoPendiente.n}` : "Primero el punto A") : rutaActual === "encargo" ? "¿Dónde lo recibes? Escribe un lugar…" : "¿A dónde vas? Escribe un lugar…") : "¿Dónde es la parada? Escribe un lugar…";
        const botonGps = f.pendiente === "A" && rutaActual !== "encargo"
          ? `<button class="boton activar-ubicacion" data-activar-ubicacion ${pedido.buscandoA ? "disabled" : ""}>${icono("ubicarme")} ${pedido.buscandoA ? "Buscando tu ubicación…" : "Activar mi ubicación"}</button>
             <p class="nota activar-nota">Así el motorizado sabe dónde buscarte. También puedes escribir el lugar:</p>` : "";
        return `${botonGps}<div class="parada-fila pendiente ${pedido.filaNueva === "P" && f.pendiente === "P" ? "nueva" : ""}">
          <i class="${clase}">${letra}</i>
          <div class="campo-lugar"><input data-nuevo="${f.pendiente}" maxlength="200" placeholder="${ph}" ${f.bloqueada ? "disabled" : ""} autocomplete="off"><div class="sugerencias" hidden></div></div>
          <button class="quitar" data-en-mapa="${f.pendiente}" aria-label="Marcar en el mapa" ${f.bloqueada ? "disabled" : ""}>${icono("pin")}</button>
          ${f.pendiente === "P" ? `<button class="quitar" data-cancelar-parada aria-label="Quitar parada">${icono("cerrar")}</button>` : ""}
        </div>`;
      }
      const i = f.i;
      // El punto A sale solo (tu ubicación): se muestra como una línea, sin casilla; se puede cambiar o agregar referencia.
      if (i === 0 && rutaActual !== "encargo") {
        const ref = pedido.refs[0] || "";
        const esGps = !ref || ref === "Mi ubicación actual";
        return `<div class="parada-fila origen-auto" data-fila="0"><i class="${clasePunto(0, n)}">A</i>
          <span class="origen-texto"><b>${esGps ? "Tu ubicación actual" : esc(ref)}</b><small>Aquí te busca el motorizado</small>
            <span class="origen-ref" ${pedido.verRefA ? "" : "hidden"}><input data-ref-a maxlength="120" placeholder="Referencia: casa azul, frente a…" value="${esc(pedido.refA || "")}" autocomplete="off"></span></span>
          <span class="origen-botones"><button class="enlace" data-ver-ref-a>${pedido.verRefA ? "" : "+ Referencia"}</button><button class="enlace" data-cambiar-a>Cambiar</button></span>
        </div>`;
      }
      const movible = i > 0 && n >= 3 && !pedido.paradaPendiente;
      return `<div class="parada-fila ${pedido.filaNueva === i ? "nueva" : ""}" data-fila="${i}">
        <i class="${clasePunto(i, n)} ${movible ? "asa" : ""}" ${movible ? `data-arrastrar="${i}" title="Arrastra para cambiar el orden"` : ""}>${letraPunto(i, n)}${movible ? `<b class="agarre">${icono("agarrar")}</b>` : ""}</i>
        <div class="campo-lugar"><input data-ref="${i}" maxlength="200" placeholder="${i === 0 ? "Referencia (opcional): casa azul, frente a…" : "Referencia (opcional)"}" value="${esc(pedido.refs[i] || "")}" autocomplete="off"><div class="sugerencias" hidden></div></div>
        <button class="estrella-fav ${esFavorito(pedido.puntos[i]) ? "on" : ""}" data-fav="${i}" aria-label="Guardar en mis lugares">${icono("favorito")}</button>
        ${i > 0 ? `<button class="quitar" data-quitar="${i}" aria-label="Quitar punto">${icono("cerrar")}</button>` : ""}
      </div>`;
    }).join("");
    void total;
    pedido.filaNueva = null;

    const listo = async () => {
      await recalcular();
      if (!enPedido() || $(".selector")) return;
      // Si está escribiendo el monto, no se le mueve la casilla: solo se actualiza el texto del precio.
      if (document.activeElement && document.activeElement.id === "oferta") { $("#oferta").dispatchEvent(new Event("input")); return; }
      alCambiar();
    };
    // Puntos ya marcados: lo escrito es la referencia; si eliges una sugerencia, el punto cambia a ese lugar.
    $$("[data-ref]").forEach((el) => {
      const i = Number(el.dataset.ref);
      el.addEventListener("input", () => { pedido.refs[i] = el.value; });
      sugerir(el, i === 0, (l) => {
        pedido.puntos[i] = L.latLng(l.lat, l.lng); pedido.refs[i] = l.n; pedido.km = null;
        alCambiar(); listo();
      });
    });
    // Punto que falta: al elegir una sugerencia se agrega (A, B o parada antes de B).
    $$("[data-nuevo]").forEach((el) => sugerir(el, el.dataset.nuevo === "A", (l) => {
      const p = L.latLng(l.lat, l.lng);
      if (el.dataset.nuevo === "P") { const k = pedido.puntos.length - 1; pedido.puntos.splice(k, 0, p); pedido.refs.splice(k, 0, l.n); pedido.paradaPendiente = false; }
      else { pedido.puntos.push(p); pedido.refs.push(l.n); }
      pedido.km = null;
      alCambiar(); listo();
      setTimeout(() => { const sig = $("[data-nuevo]:not([disabled])"); if (sig) sig.focus(); }, 60);
    }));
    $$("[data-en-mapa]").forEach((b) => (b.onclick = () => abrirSelector(b.dataset.enMapa === "P")));
    if ($("[data-cambiar-a]")) $("[data-cambiar-a]").onclick = () => hojaBuscar({ modo: "origen" });
    if ($("[data-activar-ubicacion]")) $("[data-activar-ubicacion]").onclick = (e) => activarUbicacion(e.currentTarget);
    if ($("[data-ver-ref-a]")) $("[data-ver-ref-a]").onclick = () => { pedido.verRefA = true; $(".origen-ref").hidden = false; $("[data-ver-ref-a]").textContent = ""; $("[data-ref-a]").focus(); };
    if ($("[data-ref-a]")) $("[data-ref-a]").addEventListener("input", (e) => { pedido.refA = e.target.value; });
    if ($("[data-cancelar-parada]")) $("[data-cancelar-parada]").onclick = () => { pedido.paradaPendiente = false; alCambiar(); };
    $$("[data-fav]").forEach((b) => (b.onclick = async () => { await alternarFavorito(Number(b.dataset.fav)); b.classList.toggle("on", esFavorito(pedido.puntos[Number(b.dataset.fav)])); }));
    $$("[data-quitar]").forEach((b) => (b.onclick = async () => {
      const i = Number(b.dataset.quitar);
      pedido.puntos.splice(i, 1); pedido.refs.splice(i, 1);
      await recalcular(); alCambiar();
    }));
    $$("[data-arrastrar]").forEach((asa) => arrastrable(asa, (desde, hasta) => {
      const [p] = pedido.puntos.splice(desde, 1), [r] = pedido.refs.splice(desde, 1);
      pedido.puntos.splice(hasta, 0, p); pedido.refs.splice(hasta, 0, r);
      pedido.km = null; pedido.filaNueva = hasta;
      alCambiar(); listo();
    }));
  }

  // Cambiar el orden de la ruta: se mantiene apretada la letra de una parada (o de B) y se arrastra
  // arriba o abajo. El punto A (donde te buscan) no se mueve.
  function arrastrable(asa, alSoltar) {
    asa.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const fila = asa.closest(".parada-fila");
      const filas = $$("#paradas .parada-fila[data-fila]").filter((f) => Number(f.dataset.fila) > 0);
      const desde = Number(fila.dataset.fila);
      const rects = new Map(filas.map((f) => [f, f.getBoundingClientRect()]));
      const alto = rects.get(fila).height + 8;
      const y0 = e.clientY;
      let hasta = desde;
      asa.setPointerCapture(e.pointerId);
      fila.classList.add("arrastrando");
      $("#paradas").classList.add("ordenando");
      if (navigator.vibrate) navigator.vibrate(15);
      const mover = (ev) => {
        const r0 = rects.get(fila);
        const dy = Math.max(rects.get(filas[0]).top - r0.top - alto * 0.6, Math.min(rects.get(filas[filas.length - 1]).top - r0.top + alto * 0.6, ev.clientY - y0));
        fila.style.transform = `translateY(${dy}px) scale(1.02)`;
        const centro = r0.top + r0.height / 2 + dy;
        const antes = filas.filter((f) => f !== fila && rects.get(f).top + rects.get(f).height / 2 < centro).length;
        const nuevo = 1 + antes;
        if (nuevo !== hasta && navigator.vibrate) navigator.vibrate(8);
        hasta = nuevo;
        filas.forEach((f) => {
          if (f === fila) return;
          const k = Number(f.dataset.fila);
          const corre = desde < hasta && k > desde && k <= hasta ? -alto : hasta < desde && k >= hasta && k < desde ? alto : 0;
          f.style.transform = corre ? `translateY(${corre}px)` : "";
        });
      };
      const soltar = () => {
        asa.removeEventListener("pointermove", mover);
        asa.removeEventListener("pointerup", soltar);
        asa.removeEventListener("pointercancel", soltar);
        filas.forEach((f) => (f.style.transform = ""));
        fila.classList.remove("arrastrando");
        $("#paradas").classList.remove("ordenando");
        if (hasta !== desde) alSoltar(desde, hasta);
      };
      asa.addEventListener("pointermove", mover);
      asa.addEventListener("pointerup", soltar);
      asa.addEventListener("pointercancel", soltar);
    });
  }

  // Ordena las paradas (entre A y B) para que el recorrido sea lo más corto posible.
  async function ordenarParadas(alCambiar) {
    const pts = pedido.puntos, n = pts.length;
    const medio = pts.slice(1, -1).map((p, k) => ({ p, r: pedido.refs[k + 1] }));
    const largo = (orden) => {
      const ruta = [pts[0], ...orden.map((x) => x.p), pts[n - 1], ...(pedido.retorno ? [pts[0]] : [])];
      let d = 0; for (let k = 1; k < ruta.length; k++) d += lineaRecta(ruta[k - 1], ruta[k]); return d;
    };
    const permutar = (a) => (a.length <= 1 ? [a] : a.flatMap((x, k) => permutar([...a.slice(0, k), ...a.slice(k + 1)]).map((r) => [x, ...r])));
    const actual = largo(medio);
    const mejor = permutar(medio).reduce((m, o) => (largo(o) < largo(m) ? o : m), medio);
    if (largo(mejor) >= actual - 0.01) return aviso("Las paradas ya están en el mejor orden");
    mejor.forEach((x, k) => { pts[k + 1] = x.p; pedido.refs[k + 1] = x.r; });
    pedido.km = null;
    aviso(`Ordenamos las paradas: ${((actual - largo(mejor)) * 1.3).toFixed(1)} km menos aprox.`);
    alCambiar();
    await recalcular();
    if (enPedido() && !$(".selector")) alCambiar();
  }

  // Lista de lugares sugeridos debajo de una casilla, según lo que se va escribiendo.
  function sugerir(input, conMiUbicacion, alElegir) {
    const caja = input.parentElement.querySelector(".sugerencias");
    const cerca = pedido.puntos[0];
    const pintar = () => {
      const q = normalizar(input.value.trim());
      const favs = favoritos.leer().map((f) => ({ ...f, t: "favorito", mio: true }));
      let lista;
      if (q.length < 2) {
        // Sin escribir: tu ubicación, tus lugares guardados y los lugares conocidos que puso el administrador.
        lista = [...favs.slice(0, 5), ...(lugares || []).filter((l) => l.propio).slice(0, 5)];
      } else {
        const palabras = q.split(/\s+/);
        const puntaje = (l) => {
          const nom = normalizar(l.n);
          if (!coincideLugar(l, palabras)) return null;
          let p = nom.startsWith(q) ? 0 : nom.split(/\s+/).some((w) => w.startsWith(palabras[0])) ? 1 : 2;
          if (l.mio) p -= 3; else if (l.propio) p -= 2; else if (l.t === "sector") p -= 0.5;
          if (cerca) p += Math.min(lineaRecta(cerca, l), 10) / 10;
          return p;
        };
        lista = [...favs, ...(lugares || [])].map((l) => ({ l, p: puntaje(l) })).filter((x) => x.p != null)
          .sort((a, b) => a.p - b.p).slice(0, 7).map((x) => x.l);
      }
      const items = [
        ...(conMiUbicacion ? [{ yo: true, n: "Mi ubicación actual", t: "otro" }] : []),
        ...lista,
      ];
      caja.innerHTML = items.map((l, k) => {
        const tipo = l.mio ? tipoMio(l) : tipoLugar(l.t);
        const ic = l.yo ? "ubicarme" : tipo.icono;
        const color = l.yo ? "#2563eb" : tipo.color;
        const sub = l.yo ? "Usar el GPS del teléfono" : l.mio ? "Tus lugares" : l.propio && q.length < 2 ? "Lugar conocido de El Moján" : tipoLugar(l.t).nombre;
        return `<button type="button" data-k="${k}"><span class="lugar" style="background:${color}">${icono(ic)}</span><span><b>${esc(l.n)}</b><small>${esc(sub)}</small></span></button>`;
      }).join("")
        + (q.length >= 2 && !lista.length ? `<p class="nota">No encontramos «${esc(input.value.trim())}». Márcalo en el mapa con el botón ${icono("pin")}.</p>` : "")
        + `<button type="button" data-mapa><span class="lugar" style="background:#1d4ed8">${icono("pin")}</span><span><b>Marcar en el mapa</b><small>Toca el lugar exacto</small></span></button>`;
      caja.hidden = false;
      // Se elige al soltar (click), no al poner el dedo: así se puede deslizar la lista sin elegir nada.
      // El mousedown se frena para que el campo no pierda el foco antes del click.
      $$("[data-k], [data-mapa]", caja).forEach((b) => b.addEventListener("mousedown", (e) => e.preventDefault()));
      $$("[data-k]", caja).forEach((b) => b.addEventListener("click", (e) => {
        e.preventDefault();
        const l = items[Number(b.dataset.k)];
        caja.hidden = true; input.blur();
        if (!l.yo) return alElegir(l);
        if (!navigator.geolocation) return aviso("Tu teléfono no permite usar la ubicación");
        aviso("Buscando tu ubicación…");
        navigator.geolocation.getCurrentPosition(
          (p) => alElegir({ n: "Mi ubicación actual", lat: p.coords.latitude, lng: p.coords.longitude }),
          () => aviso("No se pudo obtener tu ubicación. Activa el GPS y da permiso."),
          { enableHighAccuracy: true, timeout: 15000 }
        );
      }));
      $("[data-mapa]", caja).addEventListener("click", (e) => {
        e.preventDefault(); caja.hidden = true; input.blur();
        abrirSelector(input.dataset.nuevo === "P");
      });
      // Además, lo que encuentra Google Maps (llega un momento después).
      clearTimeout(input._google);
      if (q.length >= 3 && hayBuscadorGoogle()) input._google = setTimeout(() => masDeGoogle(input, caja, alElegir), 450);
    };
    input.addEventListener("input", pintar);
    input.addEventListener("focus", () => {
      pintar();
      // Que la lista no quede tapada por la barra de abajo.
      setTimeout(() => input.scrollIntoView({ behavior: "smooth", block: "center" }), 250);
    });
    input.addEventListener("blur", (e) => { if (!caja.contains(e.relatedTarget)) setTimeout(() => { caja.hidden = true; }, 250); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { const b = $("[data-k]", caja); if (b) b.click(); } });
  }

  // Resultados de Google en la lista de sugerencias (debajo de los lugares propios).
  async function masDeGoogle(input, caja, alElegir) {
    const texto = input.value.trim();
    const res = await buscarGoogle(texto, pedido.puntos[0] || null);
    if (!res.length || input.value.trim() !== texto || caja.hidden) return;
    $$(".de-google, .sugerencias .nota", caja).forEach((x) => x.remove());
    $("[data-mapa]", caja).insertAdjacentHTML("beforebegin", res.map((g, k) => `<button type="button" class="de-google" data-g="${k}"><span class="lugar" style="background:#1d4ed8">${icono("pin")}</span><span><b>${esc(g.n)}</b><small>${esc(g.sub)} · Google</small></span></button>`).join(""));
    $$("[data-g]", caja).forEach((b) => {
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", async (e) => {
        e.preventDefault(); caja.hidden = true; input.blur();
        const g = res[Number(b.dataset.g)];
        const l = await lugarGoogle(g.id, g.n);
        if (!l) return aviso("No se pudo abrir ese lugar. Márcalo en el mapa.");
        if (!enZona(l)) return aviso("Ese lugar queda fuera de la zona de Whereapp.");
        alElegir(l);
      });
    });
  }

  // ---------- Mapa en pantalla completa para elegir A, paradas y B ----------
  function abrirSelector(agregar = false) {
    if ($(".selector")) return;
    pedido.agregando = agregar && pedido.puntos.length >= 2;
    const caja = document.createElement("div");
    caja.className = "selector";
    caja.innerHTML = `
      <div class="selector-arriba">
        <div class="buscador">${icono("buscar")}<input id="buscar" type="search" placeholder="Buscar escuela, mercado, playa…" autocomplete="off">
          <button class="quitar" id="cerrar-sel" aria-label="Cerrar">${icono("cerrar")}</button></div>
        <div class="resultados" id="resultados" hidden></div>
        <div class="guia" id="guia"></div>
      </div>
      <div class="mapa-sel" id="mapa-sel"></div>
      <div class="selector-abajo">
        <div class="chips favoritos" id="favoritos"></div>
        <div class="chips" id="chips"></div>
        <div class="botones">
          <button class="boton secundario" id="sel-ubicacion">${icono("ubicarme")} Mi ubicación (A)</button>
          <button class="boton secundario" id="sel-agregar">${icono("mas")} Parada</button>
        </div>
        <button class="boton" id="listo">Listo</button>
      </div>`;
    document.body.append(caja);
    document.body.classList.add("con-selector");
    const m = nuevoMapa("mapa-sel", "libre", { yo: true });
    const capaMios = L.layerGroup().addTo(m);
    const capa = L.layerGroup().addTo(m);
    encuadrar(m);
    setTimeout(() => m.invalidateSize(), 50);
    let guardando = false;
    let moviendo = null;   // índice del lugar guardado que se está reubicando (null = lugar nuevo)
    let buscandoYo = false;   // mientras se busca tu ubicación para ponerla como A
    let ajustando = null;     // índice del punto (A, parada o B) que se está moviendo con la mira
    const ir = (p, z) => m.flyTo(p, Math.max(z, m.getZoom()), { duration: 0.6 });
    // Falta poner un punto (A, B o la parada pedida): se marca con la mira del centro.
    const pendiente = () => !guardando && ajustando == null && !buscandoYo && (pedido.puntos.length < 2 || pedido.agregando);
    const conMira = () => guardando || ajustando != null || pendiente();
    // Qué letra y color lleva la mira: la del punto que se va a poner o mover.
    const letraMira = () => {
      const n = pedido.puntos.length;
      if (ajustando != null) return { l: letraPunto(ajustando, n), c: ajustando === 0 ? "#16a34a" : ajustando === n - 1 ? colorMarca() : "#f59e0b", q: ajustando === 0 ? "el punto A" : ajustando === n - 1 ? "el punto B" : `la parada ${ajustando}` };
      if (n === 0) return { l: "A", c: "#16a34a", q: "A" };
      if (n === 1) return { l: "B", c: colorMarca(), q: "B" };
      return { l: String(n - 1), c: "#f59e0b", q: "la parada" };
    };
    // Mover un punto ya puesto: el mapa se centra en él y la mira toma su lugar.
    const ajustar = (i) => {
      if (guardando) return;
      ajustando = i; pedido.agregando = false;
      m.flyTo(pedido.puntos[i], Math.max(m.getZoom(), 17), { duration: 0.5 });
      pintar();
    };
    // Usa un lugar (de la lista, buscado o tocado): mueve el punto que se ajusta o pone el siguiente.
    const usar = (latlng, nombre = "") => {
      if (ajustando != null) {
        const i = ajustando; ajustando = null;
        pedido.puntos[i] = latlng; if (nombre) pedido.refs[i] = nombre;
        return cambiar();
      }
      poner(latlng, nombre);
    };

    // Mis lugares en el mapa: tocarlos los usa como punto.
    const pintarMios = () => {
      capaMios.eachLayer((x) => x.unbindTooltip());
      capaMios.clearLayers();
      favoritos.leer().forEach((f) => {
        const mk = L.marker([f.lat, f.lng], { icon: iconoMio(f), zIndexOffset: 500 }).addTo(capaMios);
        mk.bindTooltip(esc(f.n), { permanent: true, direction: "top", offset: [0, -34], className: "nombre-mio" });
        mk.on("click", () => { if (guardando) return m.flyTo([f.lat, f.lng], Math.max(m.getZoom(), 17), { duration: 0.4 }); usar(L.latLng(f.lat, f.lng), f.n); });
      });
    };

    const pintar = () => {
      const n = pedido.puntos.length;
      dibujarRecorrido(m, capa, true, cambiar, { oculto: ajustando, alTocar: ajustar });
      caja.classList.toggle("con-mira", conMira());
      const lm = guardando ? { l: icono("favorito"), c: "#ec4899" } : letraMira();
      $(".mira", caja).style.setProperty("--color-mira", lm.c);
      $(".mira .pin span", caja).innerHTML = lm.l;
      $("#guardar-mira", caja).innerHTML = `${icono("check")} ${guardando ? "Guardar este punto" : ajustando != null ? `Mover ${lm.l} aquí` : `Poner ${lm.l} aquí`}`;
      $("#cancelar-mira", caja).hidden = ajustando == null;
      $("#guia", caja).innerHTML = guardando
        ? `${icono("pin")}<span>Mueve el mapa hasta que la <b>punta del pin</b> quede justo en ${moviendo != null ? `«${esc(favoritos.leer()[moviendo]?.n || "el lugar")}»` : "el lugar"}. Acerca con dos dedos.</span><button class="boton secundario chico" id="guardar-aqui">${icono("ubicarme")} Aquí estoy</button>`
        : ajustando != null
        ? `<i class="${clasePunto(ajustando, n)}">${letraPunto(ajustando, n)}</i><span>Mueve el mapa hasta que la <b>punta</b> quede donde va ${letraMira().q}.</span>`
        : n === 0 && buscandoYo
        ? `${icono("ubicarme")}<span>Buscando tu ubicación… También puedes mover el mapa.</span>`
        : n === 0
        ? `<i class="letra-a">A</i><span>Mueve el mapa hasta donde te buscamos, o búscalo arriba</span>`
        : n === 1
        ? `<i class="letra-b">B</i><span>Mueve el mapa hasta <b>a dónde vas</b> (o toca un lugar) y pon la punta justo ahí</span>`
        : pedido.agregando
        ? `<i class="letra-p">${n - 1}</i><span>Mueve el mapa hasta la parada y pon la punta justo ahí</span>`
        : `${icono("check")}<span>¡Listo! Para corregir un punto, <b>tócalo</b> en el mapa o abajo</span>`;
      $("#chips", caja).innerHTML = pedido.puntos.map((_, i) => `<button class="chip-punto ${i === ajustando ? "activo" : ""}" data-ajustar="${i}" aria-label="Mover este punto"><i class="${clasePunto(i, n)}">${letraPunto(i, n)}</i>${esc(pedido.refs[i] || "Punto marcado")}${icono("pin")}</button>`).join("")
        || `<span class="nota">Puedes buscar un lugar arriba o tocar el mapa.</span>`;
      const favs = favoritos.leer();
      $("#favoritos", caja).innerHTML = `<button class="chip-fav nuevo ${guardando ? "activo" : ""}" id="nuevo-lugar">${icono(guardando ? "cerrar" : "mas")} ${guardando ? "Cancelar" : "Guardar lugar"}</button>`
        + favs.map((f, i) => `<button class="chip-fav" data-favi="${i}"><span class="punto-tipo" style="background:${tipoMio(f).color}">${icono(tipoMio(f).icono)}</span>${esc(f.n)}</button>`).join("")
        + (favs.length ? `<button class="chip-fav editar" id="editar-lugares">${icono("basura")} Editar</button>` : "");
      $$("[data-ajustar]", caja).forEach((b) => (b.onclick = () => ajustar(Number(b.dataset.ajustar))));
      $$("[data-favi]", caja).forEach((b) => (b.onclick = () => { const f = favs[Number(b.dataset.favi)]; guardando = false; ir([f.lat, f.lng], 16); usar(L.latLng(f.lat, f.lng), f.n); }));
      $("#nuevo-lugar", caja).onclick = () => {
        guardando = !guardando; moviendo = null; ajustando = null;
        if (guardando && m.getZoom() < 17) m.flyTo(m.getCenter(), 17, { duration: 0.5 });
        pintar();
      };
      if ($("#editar-lugares", caja)) $("#editar-lugares", caja).onclick = () => editarLugares(() => { pintarMios(); pintar(); }, (i) => {
        const f = favoritos.leer()[i]; if (!f) return;
        guardando = true; moviendo = i;
        m.flyTo([f.lat, f.lng], 18, { duration: 0.6 });
        pintar();
      });
      if ($("#guardar-aqui", caja)) $("#guardar-aqui", caja).onclick = () => {
        if (!navigator.geolocation) return aviso("Tu teléfono no permite usar la ubicación");
        // Espera la mejor lectura del GPS (hasta 8 s o ±15 m) y centra la mira ahí; la persona ajusta y confirma.
        aviso("Buscando tu ubicación exacta…");
        let mejor = null;
        const id = navigator.geolocation.watchPosition((p) => {
          if (!mejor || p.coords.accuracy < mejor.coords.accuracy) mejor = p;
          if (p.coords.accuracy <= 15) listo();
        }, () => { navigator.geolocation.clearWatch(id); aviso("No se pudo obtener tu ubicación. Activa el GPS y da permiso."); },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
        const fin = setTimeout(() => listo(), 8000);
        function listo() {
          clearTimeout(fin); navigator.geolocation.clearWatch(id);
          if (!mejor || !document.body.contains(caja)) return;
          m.flyTo([mejor.coords.latitude, mejor.coords.longitude], 18, { duration: 0.6 });
          aviso(`Te ubicamos (±${Math.round(mejor.coords.accuracy)} m). Ajusta la mira si hace falta y toca «Guardar este punto».`);
          mejor = null;
        }
      };
      const agregarBtn = $("#sel-agregar", caja);
      agregarBtn.disabled = n < 2 || n >= MAX_PUNTOS;
      agregarBtn.classList.toggle("activo", pedido.agregando);
      $("#listo", caja).innerHTML = n < 2 ? "Listo" : pedido.km != null ? `Listo · ${resumenRecorrido()} · ${usd(precioPedido())}` : "Calculando…";
    };
    // Si cerró el mapa antes de que llegara la ruta, se repinta el pedido (si no, se quedaba "Calculando el precio…").
    const cambiar = async () => { pedido.km = null; pintar(); await recalcular(); if (document.body.contains(caja)) pintar(); else if (enPedido() && !$(".selector")) vistaPedir(); };

    // Agrega un punto: 1.º = A, 2.º = B; con "Parada" se mete antes de B.
    const poner = (latlng, nombre = "") => {
      const n = pedido.puntos.length;
      if (n < 2) { pedido.puntos.push(latlng); pedido.refs.push(nombre); }
      else if (pedido.agregando) { pedido.puntos.splice(n - 1, 0, latlng); pedido.refs.splice(n - 1, 0, nombre); pedido.agregando = false; pedido.paradaPendiente = false; }
      else { aviso("Para corregir un punto, tócalo. Para otra parada, toca «Parada»."); return; }
      if (pedido.puntos.length === 2) encuadrar(m);
      else if (pedido.puntos.length === 1) m.flyTo(latlng, Math.max(m.getZoom() - 1, 15), { duration: 0.5 });
      cambiar();
    };
    const guardarAqui = async (latlng) => {
      // Reubicar un lugar ya guardado: solo cambia su punto.
      if (moviendo != null) {
        const lista = favoritos.leer();
        if (lista[moviendo]) { lista[moviendo] = { ...lista[moviendo], lat: latlng.lat, lng: latlng.lng }; favoritos.guardar(lista); aviso(`«${lista[moviendo].n}» quedó en el punto nuevo`); }
        guardando = false; moviendo = null; pintarMios(); pintar();
        return;
      }
      const marca = L.marker(latlng, { icon: iconoMio({ tipo: "otro" }) }).addTo(m);
      const lugar = await guardarLugar(latlng);
      m.removeLayer(marca);
      guardando = false;
      if (!document.body.contains(caja)) return;
      pintarMios(); pintar();
      if (lugar && pedido.puntos.length < 2) poner(L.latLng(lugar.lat, lugar.lng), lugar.n);
    };
    // Con la mira, tocar el mapa solo lo lleva a ese sitio; el punto se fija con el botón.
    m.on("click", (e) => {
      if (conMira()) return m.flyTo(e.latlng, Math.max(m.getZoom(), 17), { duration: 0.4 });
      aviso("Para corregir un punto, tócalo. Para otra parada, toca «Parada».");
    });
    // Mira fija en el centro y sus botones para confirmar o cancelar.
    $(".mapa-sel", caja).insertAdjacentHTML("beforeend", `<div class="mira"><div class="pin"><span></span></div><i></i></div>`);
    caja.insertAdjacentHTML("beforeend", `<div class="botones-mira"><button class="boton secundario" id="cancelar-mira" hidden>${icono("cerrar")}</button><button class="boton guardar-mira" id="guardar-mira"></button></div>`);
    $("#guardar-mira", caja).onclick = () => {
      const c = m.getCenter();
      if (guardando) return guardarAqui(c);
      if (!L.latLngBounds(m.options.maxBounds).contains(c)) return aviso("Ese punto está fuera de El Moján");
      usar(c);
    };
    $("#cancelar-mira", caja).onclick = () => { ajustando = null; pintar(); };
    pintarMios();

    // Tu ubicación se pone sola como punto A (si todavía no marcaste nada).
    const vacio = pedido.puntos.length === 0;
    buscandoYo = vacio;
    m.miUbicacion.then((aqui) => {
      buscandoYo = false;
      if (!document.body.contains(caja) || !vacio || pedido.puntos.length) return pintar();
      if (!aqui) { pintar(); return aviso("Activa el GPS para ponerte en el mapa automáticamente"); }
      if (!L.latLngBounds(m.options.maxBounds).contains(aqui)) { pintar(); return aviso("Estás fuera de El Moján: marca el punto A en el mapa"); }
      pedido.puntos.push(aqui); pedido.refs.push("Mi ubicación actual");
      ir(aqui, 17);
      cambiar();
      aviso("Te ubicamos: el punto A es donde estás. Ahora toca a dónde vas.");
    });

    // Lugares de El Moján: se ven al acercarse; tocar uno lo usa como punto con su nombre.
    mostrarLugares(m, (l) => (guardando ? m.flyTo([l.lat, l.lng], Math.max(m.getZoom(), 17), { duration: 0.4 }) : usar(L.latLng(l.lat, l.lng), l.n))).listo
      .then((l) => { lugares = l; })
      .catch(() => aviso("No se pudieron cargar los lugares. Puedes tocar el mapa igual."));

    // Buscador de lugares por nombre o tipo.
    const buscar = $("#buscar", caja), res = $("#resultados", caja);
    buscar.addEventListener("input", () => {
      const q = normalizar(buscar.value.trim());
      if (q.length < 2) { res.hidden = true; return; }
      lugares = lugares || [];
      const misLugares = favoritos.leer().filter((f) => normalizar(f.n).includes(q)).map((f) => ({ ...f, t: "favorito" }));
      const hallados = [...misLugares, ...ordenarLugares(lugares, q, pedido.puntos[0] || null)].slice(0, 8);
      res.hidden = false;
      res.innerHTML = hallados.length ? hallados.map((l, i) => `<button data-i="${i}"><span class="lugar" style="background:${tipoLugar(l.t).color}">${icono(tipoLugar(l.t).icono)}</span><span><b>${esc(l.n)}</b><small>${esc(tipoLugar(l.t).nombre)}</small></span></button>`).join("")
        : `<p class="nota">No encontramos «${esc(buscar.value)}». Toca el mapa en su lugar.</p>`;
      // Lo que encuentra Google Maps, debajo.
      clearTimeout(buscar._google);
      if (q.length >= 3 && hayBuscadorGoogle()) buscar._google = setTimeout(async () => {
        const texto = buscar.value.trim();
        const gs = await buscarGoogle(texto, pedido.puntos[0] || null);
        if (!gs.length || buscar.value.trim() !== texto) return;
        if (!hallados.length) res.innerHTML = "";
        res.insertAdjacentHTML("beforeend", gs.map((g, k) => `<button data-gi="${k}"><span class="lugar" style="background:#1d4ed8">${icono("pin")}</span><span><b>${esc(g.n)}</b><small>${esc(g.sub)} · Google</small></span></button>`).join(""));
        $$("[data-gi]", res).forEach((b) => (b.onclick = async () => {
          const g = gs[Number(b.dataset.gi)];
          res.hidden = true; buscar.value = ""; buscar.blur();
          const l = await lugarGoogle(g.id, g.n);
          if (!l) return aviso("No se pudo abrir ese lugar");
          if (!enZona(l)) return aviso("Ese lugar queda fuera de la zona de Whereapp.");
          if (guardando) return ir([l.lat, l.lng], 18);
          ir([l.lat, l.lng], 17);
          usar(L.latLng(l.lat, l.lng), l.n);
        }));
      }, 450);
      $$("[data-i]", res).forEach((b) => (b.onclick = () => {
        const l = hallados[Number(b.dataset.i)];
        res.hidden = true; buscar.value = ""; buscar.blur();
        if (guardando) return ir([l.lat, l.lng], 18);
        ir([l.lat, l.lng], 17);
        usar(L.latLng(l.lat, l.lng), l.n);
      }));
    });

    $("#sel-agregar", caja).onclick = () => { pedido.agregando = !pedido.agregando; ajustando = null; pintar(); };
    $("#sel-ubicacion", caja).onclick = () => {
      if (!navigator.geolocation) return aviso("Tu teléfono no permite usar la ubicación");
      const usar = (aqui) => {
        if (!document.body.contains(caja)) return;   // ya cerró el mapa
        if (pedido.puntos.length) { pedido.puntos[0] = aqui; pedido.refs[0] = pedido.refs[0] || "Mi ubicación actual"; }
        else { pedido.puntos.push(aqui); pedido.refs.push("Mi ubicación actual"); }
        ir(aqui, 16);
        cambiar();
      };
      if (m._yo) return usar(m._yo);
      aviso("Buscando tu ubicación…");
      navigator.geolocation.getCurrentPosition(
        (p) => usar(L.latLng(p.coords.latitude, p.coords.longitude)),
        () => aviso("No se pudo obtener tu ubicación. Activa el GPS y da permiso."),
        { enableHighAccuracy: true, timeout: 15000 }
      );
    };
    cerrarSelector = () => {
      cerrarSelector = null;
      m.stop(); m.remove(); caja.remove();
      document.body.classList.remove("con-selector");
      pedido.agregando = false;
    };
    const cerrar = () => {
      if (cerrarSelector) cerrarSelector();
      if (enPedido()) vistaPedir();
    };
    $("#cerrar-sel", caja).onclick = cerrar;
    $("#listo", caja).onclick = () => {
      if (pedido.puntos.length < 2) return aviso("Marca al menos el punto A y el punto B");
      cerrar();
    };
    pintar();
  }

  try { if (/[?&]nativo=2\b/.test(location.search)) localStorage.setItem("whereapp.nativo", "2"); } catch {}
  const puedePedirPermiso = () => { try { return enApp() && localStorage.getItem("whereapp.nativo") === "2"; } catch { return false; } };
  // App instalada: abre la ventana de permiso de Android (o los Ajustes de Whereapp si ya no deja preguntar).
  // Al volver a la app se intenta otra vez solo.
  function pedirPermisoNativo() {
    const alVolver = () => { if (document.visibilityState !== "visible") return; document.removeEventListener("visibilitychange", alVolver); setTimeout(() => activarUbicacion($("[data-activar-ubicacion]"), true), 400); };
    document.addEventListener("visibilitychange", alVolver);
    location.href = "intent://permiso-ubicacion#Intent;scheme=whereapp;package=com.whereapp.cliente;end";
  }

  // Botón «Activar mi ubicación»: pide el GPS (y el permiso, si hace falta) y pone el punto A.
  function activarUbicacion(boton, despuesDePermiso = false) {
    if (!navigator.geolocation) return explicarUbicacion(0);
    const volver = () => { if (boton && document.body.contains(boton)) { boton.disabled = false; boton.innerHTML = `${icono("ubicarme")} Activar mi ubicación`; } };
    if (boton) { boton.disabled = true; boton.innerHTML = `${icono("ubicarme")} Buscando tu ubicación…`; }
    navigator.geolocation.getCurrentPosition((p) => {
      const aqui = L.latLng(p.coords.latitude, p.coords.longitude);
      if (!enZona(aqui)) { volver(); return aviso("Estás fuera de la zona de Whereapp. Escribe dónde te buscamos."); }
      if (pedido.puntos.length) { pedido.puntos[0] = aqui; pedido.refs[0] = "Mi ubicación actual"; }
      else { pedido.puntos.push(aqui); pedido.refs.push("Mi ubicación actual"); }
      pedido.km = null; vibrar(15);
      aviso("¡Listo! Te ubicamos.");
      if (enPedido()) recalcular().then(() => { if (enPedido() && !$(".selector")) vistaPedir(); });
    }, (err) => {
      volver();
      // Negado antes: en la app instalada se vuelve a mostrar la ventana de permiso de Android.
      if (err && err.code === 1 && puedePedirPermiso() && !despuesDePermiso) return pedirPermisoNativo();
      explicarUbicacion(err && err.code);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  }
  // Por qué no se pudo usar la ubicación y qué hacer (permiso negado, GPS apagado o sin señal).
  function explicarUbicacion(codigo) {
    const app = enApp();
    const casos = {
      1: { t: "Whereapp no tiene permiso de ubicación", pasos: app
        ? ["Abre los <b>Ajustes</b> del teléfono.", "Entra en <b>Aplicaciones → Whereapp → Permisos</b>.", "Toca <b>Ubicación</b> y elige <b>Permitir mientras se usa la app</b>.", "Vuelve aquí y toca <b>Probar otra vez</b>."]
        : ["Toca el <b>candado</b> (o los tres puntos) junto a la dirección de la página.", "Entra en <b>Permisos → Ubicación</b> y elige <b>Permitir</b>.", "Vuelve aquí y toca <b>Probar otra vez</b>."] },
      2: { t: "La ubicación del teléfono está apagada", pasos: ["Desliza la barra de arriba del teléfono hacia abajo.", "Toca el botón <b>Ubicación</b> (o <b>GPS</b>) para encenderlo.", "Vuelve aquí y toca <b>Probar otra vez</b>."] },
      3: { t: "No encontramos señal de GPS", pasos: ["Revisa que la <b>Ubicación</b> del teléfono esté encendida.", "Si estás bajo techo, acércate a una ventana o sal un momento.", "Toca <b>Probar otra vez</b>, o escribe dónde te buscamos."] },
      0: { t: "Este teléfono no permite usar la ubicación", pasos: ["Escribe dónde te buscamos: un lugar, una calle o tu sector."] },
    };
    const c = casos[codigo] || casos[3];
    const fondo = document.createElement("div");
    fondo.className = "modal";
    fondo.innerHTML = `<div class="ventana"><h2>${icono("ubicarme")} ${c.t}</h2>
      <ol class="pasos-ubicacion">${c.pasos.map((x) => `<li>${x}</li>`).join("")}</ol>
      ${codigo === 1 && puedePedirPermiso() ? `<button class="boton" data-permiso>${icono("ubicarme")} Dar permiso</button>` : codigo ? `<button class="boton" data-otra>${icono("ubicarme")} Probar otra vez</button>` : ""}
      <button class="boton secundario" data-escribir>Escribir dónde me buscan</button></div>`;
    document.body.append(fondo);
    if ($("[data-otra]", fondo)) $("[data-otra]", fondo).onclick = () => { fondo.remove(); activarUbicacion($("[data-activar-ubicacion]")); };
    if ($("[data-permiso]", fondo)) $("[data-permiso]", fondo).onclick = () => { fondo.remove(); pedirPermisoNativo(); };
    $("[data-escribir]", fondo).onclick = () => { fondo.remove(); const el = $("[data-nuevo=A]"); if (el) el.focus(); };
  }

  // Referencia automática de un punto: el lugar conocido más cercano; si no hay, la calle o el sector.
  function refAutomatica(p, i) {
    let lugar = null, dl = 0.18, otro = null, dot = 0.5;
    for (const l of [...favoritos.leer(), ...(lugares || [])]) {
      const d = lineaRecta(p, l);
      if (l.t === "sector" || l.t === "calle") { if (d < dot) { dot = d; otro = l; } }
      else if (d < dl) { dl = d; lugar = l; }
    }
    if (lugar) return dl < 0.04 ? lugar.n : `Cerca de ${lugar.n}`;
    if (otro) return otro.t === "calle" ? otro.n : `Sector ${otro.n}`;
    return i === 0 ? "Punto de recogida en el mapa" : "Punto en el mapa";
  }

  // Sin señal: el pedido se queda en espera en esta pantalla y se envía solo apenas vuelva la conexión.
  let esperandoSenal = false;
  addEventListener("online", () => {
    if (!esperandoSenal) return;
    esperandoSenal = false;
    if (enPedido() && !carreraActual()) setTimeout(() => enviarPedido(true), 1200);
  });
  async function enviarPedido(reintento = false, otraVez = false) {
    if (bloqueado) return aviso(textoBloqueo());
    if (carreraActual()) return aviso("Ya tienes una carrera en curso");
    const n = pedido.puntos.length;
    if (n < 2 || pedido.km == null) return aviso("Marca el punto A y el punto B en el mapa");
    // La referencia es opcional: si falta, se pone el lugar conocido más cercano.
    if (pedido.puntos.some((_, i) => !(pedido.refs[i] || "").trim())) {
      if (!lugares) lugares = await cargarLugares().catch(() => null);
      pedido.puntos.forEach((p, i) => { if (!(pedido.refs[i] || "").trim()) pedido.refs[i] = refAutomatica(p, i); });
    }
    if (pedido.tipo === "delivery" && !pedido.nota.trim()) return aviso("Cuéntanos qué hay que llevar");
    const pub = publicando();
    if (pub && !(pedido.oferta > 0)) return aviso("Escribe cuánto quieres pagar");
    const enc = rutaActual === "encargo";
    if (enc) {
      const neg = negocios.find((x) => x.id === pedido.negocio.id);
      if (!neg || !neg.ubicacion) return aviso("Este negocio ya no está disponible");
      // El punto A tiene que ser el negocio (es donde el motorizado retira).
      const a = pedido.puntos[0];
      if (Math.abs(a.lat - neg.ubicacion.lat) > 1e-5 || Math.abs(a.lng - neg.ubicacion.lng) > 1e-5) {
        pedido.puntos[0] = L.latLng(neg.ubicacion.lat, neg.ubicacion.lng);
        pedido.refs[0] = `${neg.nombre} — ${neg.dir || ""}`.slice(0, 200);
        await recalcular(); vistaPedir();
        return aviso("El punto A es el negocio: lo dejamos en su lugar. Revisa el envío y pide otra vez.");
      }
    }
    if (!navigator.onLine) {
      esperandoSenal = true;
      aviso("Sin señal: tu pedido se enviará solo apenas vuelva la conexión");
      return vistaPedir();
    }
    $("#pedir").disabled = true;
    pedirPermisoAvisos();
    const refA = (pedido.refA || "").trim();
    const punto = (i) => ({ lat: pedido.puntos[i].lat, lng: pedido.puntos[i].lng,
      dir: (i === 0 && refA ? `${refA} (${pedido.refs[0].trim()})` : pedido.refs[i].trim()).slice(0, 200) });
    // Código de promoción (no se junta con el 50%: si el 50% es mejor, el código no se usa).
    const codigo = !pub && pedido.codigo && !(descuento(tarifas) && pedido.codigo.pct <= 50) ? pedido.codigo : null;
    const normal = codigo ? precioCodigo(tarifas, pedido.tipo, pedido.km, codigo.pct) : precio(tarifas, pedido.tipo, pedido.km);
    const monto = pub ? pedido.oferta : normal;
    const enBsExacto = pub && pedido.ofertaBs && (pedido.formaPago === "bs" || pedido.formaPago === "pagomovil");
    // Mototaxi: código de 4 números que el pasajero le dice al motorizado al subir (así sabe que es la moto correcta).
    const pin = pedido.tipo === "mototaxi" && !enc ? String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0") : null;
    const items = enc ? pedido.items.slice() : null;
    const ref = doc(collection(db, "carreras"));
    // La carrera y la hora de la última carrera del cliente van juntas (las reglas no dejan pedir varias seguidas).
    const lote = writeBatch(db);
    lote.update(doc(db, "clientes", usuario.uid), { ultimaCarrera: serverTimestamp() });
    lote.set(ref, {
      clienteUid: usuario.uid,
      clienteNombre: cliente.nombre,
      clienteTel: cliente.telefono,
      tipo: pedido.tipo,
      origen: punto(0),
      destino: punto(n - 1),
      paradas: pedido.puntos.slice(1, -1).map((_, j) => punto(j + 1)),
      retorno: pedido.retorno,
      nota: pedido.tipo === "delivery" ? pedido.nota.trim() : "",
      km: Math.round(pedido.km * 10) / 10,
      precio: monto,
      recargos: pub ? [] : recargos(tarifas),
      ...(pub ? { ofertaCliente: true, precioSugerido: precio(tarifas, pedido.tipo, pedido.km) } : {}),
      // Pedido de un negocio: qué hay que retirar y dónde (el cliente le paga los productos al negocio).
      ...(enc ? { negocio: pedido.negocio, pedido: items.map((x) => ({ i: x.id, n: x.n, c: x.c, p: x.p })), totalProductos: totalPedido(items) } : {}),
      // Descuento del 50% activo (o código de promoción): el motorizado ve el motivo antes de aceptar.
      ...(codigo ? { codigo: { c: codigo.c, pct: codigo.pct } } : descuento(tarifas) ? { descuento: descuento(tarifas) } : {}),
      ...(pin ? { conPin: true } : {}),
      // Precio original del cliente: si un motorizado cancela después de una contraoferta, vuelve a este.
      precioCliente: monto,
      formaPago: pedido.formaPago,
      tasa: tarifas.tasa > 0 ? tarifas.tasa : null,
      precioBs: enBsExacto ? pedido.ofertaBs : aBs(monto, tarifas.tasa),
      precioBsCliente: enBsExacto ? pedido.ofertaBs : aBs(monto, tarifas.tasa),
      estado: "esperando",
      paraMoto: pedido.para ? pedido.para.id : null,
      paraMotoNombre: pedido.para ? pedido.para.nombre : null,
      motoUid: null,
      calificada: false,
      cancelaciones: [],
      creada: serverTimestamp(),
    });
    if (pin) {
      lote.set(doc(db, "carreras", ref.id, "privado", "pin"), { pin });
      pines.set(ref.id, pin);
      try { localStorage.setItem("whereapp.pin." + ref.id, pin); } catch {}
    }
    const listo = () => {
      vibrar([30, 60, 30]);
      Object.assign(pedido, { puntos: [], refs: [], retorno: false, agregando: false, km: null, linea: null, nota: "", para: null, oferta: null, ofertaBs: null, ofertaTocada: false, paradaPendiente: false, yoIntentado: false, codigo: null });
      if (enc) { carrito.items = {}; carrito.negocioId = null; guardarCarrito(); limpiarEncargo(); }
      ir("carrera");
    };
    const fallo = (e) => {
      console.error(e);
      aviso(e && e.code === "permission-denied" ? "No se pudo pedir la carrera. Espera unos segundos e intenta de nuevo." : "No se pudo pedir la carrera. Revisa tu internet e intenta de nuevo.");
      if ($("#pedir")) $("#pedir").disabled = false;
    };
    // «Lo más pedido»: se suma lo que llevó de cada producto (aparte: si un producto ya no existe, el pedido igual sale).
    const contarVendidos = () => { if (items) items.forEach((x) => updateDoc(doc(db, "productos", x.id), { vendidos: increment(x.c) }).catch(() => {})); };
    try {
      await lote.commit();
      contarVendidos();
      if (reintento) aviso("¡Volvió la señal! Tu pedido ya se envió");
      listo();
    } catch (e) {
      // Pidió otro viaje hace menos de 20 s (por ejemplo, al volver la señal): se espera y se reintenta solo, una vez.
      if (e && e.code === "permission-denied" && !otraVez && !bloqueado) {
        aviso("Un momento: enviamos tu pedido en unos segundos…");
        setTimeout(() => { if (enPedido() && !carreraActual() && pedido.km != null) enviarPedido(reintento, true); else if ($("#pedir")) $("#pedir").disabled = false; }, 21000);
        return;
      }
      fallo(e);
    }
  }

  // ---------- Motorizados activos ----------
  const iniciales = (n) => String(n).trim().split(/\s+/).slice(0, 2).map((p) => p[0] || "").join("").toUpperCase();
  // Ubicación del cliente para ordenar por cercanía (se pide al ver la lista, como mucho cada 2 min).
  let miPos = null, pidiendoPos = false, ultimaPos = 0;
  function actualizarMiPos() {
    if (!navigator.geolocation || pidiendoPos || Date.now() - ultimaPos < 120000) return;
    pidiendoPos = true;
    navigator.geolocation.getCurrentPosition((p) => {
      pidiendoPos = false; ultimaPos = Date.now();
      miPos = { lat: p.coords.latitude, lng: p.coords.longitude };
      if (rutaActual === "motorizados") vistaMotorizados();
    }, () => { pidiendoPos = false; ultimaPos = Date.now(); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  }
  // Distancia del motorizado al cliente (solo si su ubicación es de los últimos 15 min).
  function cercania(m) {
    const u = m.ubicacion;
    if (!miPos || !u || Date.now() - (fecha(u.t) || 0) > 20 * 60000) return null;
    const km = lineaRecta(miPos, u) * 1.3;
    return { km, min: Math.max(1, Math.round((km / 25) * 60)) };
  }

  function vistaMotorizados() {
    actualizarMiPos();
    // Disponibles primero; luego por cercanía (si se sabe) y por calificación.
    // Sin señal: hace más de 15 min que su teléfono no manda la ubicación (puede tener la app cerrada).
    const sinSenal = (m) => { const t = m.ubicacion && fecha(m.ubicacion.t); return t ? Math.round((Date.now() - t) / 60000) : null; };
    const lista = motos.map((m) => ({ m, cerca: cercania(m), visto: sinSenal(m) })).sort((a, b) =>
      ((a.visto || 0) > 15) - ((b.visto || 0) > 15)
      || !!a.m.enCarrera - !!b.m.enCarrera
      || (a.cerca ? a.cerca.km : 1e9) - (b.cerca ? b.cerca.km : 1e9)
      || promedio(b.m) - promedio(a.m));
    const libres = motos.filter((m) => !m.enCarrera).length;
    $("#vista").innerHTML = `${htmlAnuncio()}<h1 class="titulo">Motorizados activos</h1>
      ${motos.length && !libres ? `<div class="banner-aviso">${icono("reloj")}<span><b>Todos están ocupados ahora mismo.</b> Puedes pedirle a uno y tu carrera le llega apenas termine la que tiene.</span></div>` : ""}
      <p class="nota">${miPos ? "Primero los disponibles y los más cerca de ti." : "Primero los disponibles, por calificación. Activa tu ubicación para ver quién está más cerca."}</p>
      <div class="lista">${motos.length ? lista.map(({ m, cerca, visto }) => `
        <article class="tarjeta">
          <div class="avatar tocable" data-foto-moto="${m.id}" data-perfil="${m.id}">${esc(iniciales(m.nombre))}</div>
          <div class="info"><h3 class="tocable" data-perfil="${m.id}">${esc(m.nombre)}${m.verificado ? ` <span class="pildora verificado">${icono("check")} Verificado</span>` : ""}</h3>
            <p>${icono("moto")} ${esc(m.moto || "")}${m.color ? ` ${esc(m.color.toLowerCase())}` : ""}${m.placa ? ` · Placa ${esc(m.placa)}` : ""}</p>
            <button class="ver-perfil" data-perfil="${m.id}">${icono("estrella")} Ver perfil y opiniones</button>
            <div class="etiquetas">${m.enCarrera ? `<span class="pildora ocupado">${icono("ruta")} Carrera en curso</span>` : `<span class="pildora ok">Disponible</span>`}
            ${cerca ? `<span class="pildora cerca">${icono("pin")} a ${cerca.min} min</span>` : ""}
            ${visto > 15 ? `<span class="pildora medio">${icono("reloj")} Sin señal hace ${visto > 90 ? `${Math.round(visto / 60)} h` : `${visto} min`}</span>` : ""}
            <span class="rating">${estrellas(m)}</span>${insigniasSeguridad(m)}</div></div>
          <div class="acciones">
            <a class="boton secundario" href="tel:${esc(m.telefono)}" data-llamar="${m.id}">${icono("telefono")} Llamar</a>
            <button class="boton ${m.enCarrera ? "secundario" : ""}" data-pedir="${m.id}">${m.enCarrera ? "Pedir (al terminar)" : "Pedir a este"}</button>
          </div>
        </article>`).join("") : `<div class="vacio">${icono("moto")}<b>No hay motorizados de turno ahora.</b><br>Intenta en un rato; esta lista se actualiza sola.</div>`}
      </div>`;
    $("#vista").insertAdjacentHTML("beforeend", `<p class="nota pie-legal">${PIE_LEGAL}</p>`);
    $$("[data-perfil]").forEach((b) => (b.onclick = () => verPerfil(motos.find((x) => x.id === b.dataset.perfil), b.closest("article")?.querySelector(".avatar"))));
    pintarFotos($("#vista"));
    atarAnuncios();
    $$("[data-llamar]").forEach((a) => a.addEventListener("click", () => {
      setDoc(doc(db, "llamadas", a.dataset.llamar), { n: increment(1) }, { merge: true }).catch(() => {});
    }));
    $$("[data-pedir]").forEach((b) => (b.onclick = () => {
      const m = motos.find((x) => x.id === b.dataset.pedir);
      pedido.para = { id: m.id, nombre: m.nombre };
      ir("pedir");
    }));
  }

  // Pago móvil del negocio (para pagar los productos), con botones para copiar.
  const negocioPm = (id) => { const n = negocios.find((x) => x.id === id); return n && n.pagoMovil && n.pagoMovil.telefono ? n.pagoMovil : null; };
  function pagoMovilNegocio(c) {
    if (TIENDA && !tiendaLista) cargarTienda();
    const pm = negocioPm(c.negocio.id);
    if (!pm) return "";
    const total = c.totalProductos ?? totalPedido(c.pedido);
    const enBs = c.tasa > 0 ? aBs(total, c.tasa) : tasaHoy() ? aBs(total, tasaHoy()) : null;
    const fila = (t, v) => `<div class="fila"><span>${t}</span><b>${esc(v)}</b><button class="quitar" data-copiar="${esc(v)}" aria-label="Copiar">${icono("copiar")}</button></div>`;
    const todo = `${pm.banco}\n${pm.telefono}\n${pm.cedula || pm.rif || ""}${enBs ? `\n${enBs.toFixed(2).replace(".", ",")}` : ""}`;
    return `<div class="pago-movil pm-negocio"><h4>${icono("telefono")} Pago móvil de ${esc(c.negocio.nombre)}</h4>
      ${fila("Banco", pm.banco)}${fila("Teléfono", pm.telefono)}${pm.cedula ? fila("Cédula / RIF", pm.cedula) : ""}${enBs ? fila("Monto", enBs.toFixed(2).replace(".", ",")) : ""}
      <button class="boton secundario chico" data-copiar="${esc(todo)}">${icono("copiar")} Copiar todo</button>
      <p class="nota">Confirma el total con el negocio por WhatsApp antes de pagar.</p></div>`;
  }
  // Datos del pago móvil del motorizado, con botones para copiarlos.
  function tarjetaPagoMovil(c) {
    const pm = ((seguimiento.motoUid === c.motoUid && seguimiento.moto) || motos.find((x) => x.id === c.motoUid) || {}).pagoMovil || {};
    const monto = c.precioBs ? bs(c.precioBs) : `${usd(c.precio)} en Bs`;
    if (!pm.telefono) return `<div class="caja pago-movil"><h2>${icono("telefono")} Pago móvil · ${monto}</h2>
      <p class="nota">${esc(String(c.motoNombre).split(" ")[0])} aún no registró sus datos de pago móvil. Pídeselos por el chat.</p></div>`;
    const fila = (t, v) => `<div class="fila"><span>${t}</span><b>${esc(v)}</b><button class="quitar" data-copiar="${esc(v)}" aria-label="Copiar">${icono("copiar")}</button></div>`;
    const todo = `${pm.banco}\n${pm.telefono}\n${pm.cedula}\n${c.precioBs ? Number(c.precioBs).toFixed(2).replace(".", ",") : ""}`;
    return `<div class="caja pago-movil"><h2>${icono("telefono")} Pago móvil · ${monto}</h2>
      ${fila("Banco", pm.banco)}${fila("Teléfono", pm.telefono)}${fila("Cédula", pm.cedula)}
      ${c.precioBs ? fila("Monto", Number(c.precioBs).toFixed(2).replace(".", ",")) : ""}
      <button class="boton secundario" data-copiar="${esc(todo)}">${icono("copiar")} Copiar todos los datos</button></div>`;
  }
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copiar]");
    if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copiar); aviso("Copiado"); } catch { aviso(b.dataset.copiar); }
  });

  // ---------- Contraofertas: los motorizados proponen otro precio a una carrera publicada ----------
  const ofertas = { id: null, quitar: null, lista: [], vistas: new Set(), primera: true };
  function escucharOfertas(c) {
    const toca = c && c.estado === "esperando" && c.ofertaCliente;
    if (toca && ofertas.id === c.id) return;
    if (ofertas.quitar) ofertas.quitar();
    Object.assign(ofertas, { id: null, quitar: null, lista: [], vistas: new Set(), primera: true });
    if (!toca) return;
    ofertas.id = c.id;
    ofertas.quitar = onSnapshot(collection(db, "carreras", c.id, "ofertas"), (s) => {
      ofertas.lista = s.docs.map((d) => ({ id: d.id, ...d.data() }))
        .filter((o) => Number(o.precio) > 0)
        .sort((a, b) => Number(a.precio) - Number(b.precio));
      // Avisa solo de ofertas nuevas o con precio cambiado (no al abrir la app con ofertas que ya estaban).
      const nuevas = ofertas.lista.filter((o) => !ofertas.vistas.has(`${o.id}:${o.precio}`) && motos.some((m) => m.id === o.motoUid));
      ofertas.lista.forEach((o) => ofertas.vistas.add(`${o.id}:${o.precio}`));
      if (nuevas.length && !ofertas.primera) {
        const o = nuevas[0], m = motos.find((x) => x.id === o.motoUid);
        const quien = String(m.nombre).split(" ")[0];
        notificar(`${quien} te ofrece ${usd(o.precio)}`, "Toca para ver las ofertas de los motorizados", { sonar: true });
        isla(`Nueva oferta: ${quien}`, `Te ofrece ${usd(o.precio)} · tócala para verla`, icono("dinero"));
      }
      ofertas.primera = false;
      pintarOfertas();
    }, () => {
      // Recién publicada, la carrera puede no estar todavía en el servidor y la lectura se rechaza:
      // se vuelve a intentar en un momento (si no, el cliente nunca vería las ofertas).
      const id = ofertas.id;
      Object.assign(ofertas, { id: null, quitar: null });
      setTimeout(() => { const c2 = carreraActual(); if (c2 && c2.id === id && !ofertas.id) escucharOfertas(c2); }, 2000);
    });
  }
  function pintarOfertas() {
    const caja = $("#ofertas");
    const c = carreraActual();
    if (!caja || !c) return;
    const enBs = c.formaPago === "bs" || c.formaPago === "pagomovil";
    // Los datos (nombre, moto, calificación) salen del perfil real del motorizado, no de lo que escribió en la oferta.
    // Solo se muestran ofertas de motorizados activos y de turno.
    const validas = ofertas.lista.map((o) => ({ o, m: motos.find((x) => x.id === o.motoUid) })).filter((x) => x.m);
    const precioC = Number(c.precioCliente ?? c.precio);
    caja.innerHTML = validas.length ? validas.map(({ o, m }) => `
      <article class="tarjeta oferta-moto">
        <div class="avatar" data-foto-moto="${esc(m.id)}">${esc(iniciales(m.nombre))}</div>
        <div class="info"><h3>${esc(m.nombre)}</h3>
          <p>${icono("moto")} ${esc(m.moto || "")}${m.placa ? ` · Placa ${esc(m.placa)}` : ""}</p>
          <div class="etiquetas"><span class="rating">${estrellas(m)}</span>${insigniasSeguridad(m, 0)}${m.enCarrera ? `<span class="pildora ocupado">Termina otra carrera primero</span>` : ""}</div></div>
        <div class="acciones"><div class="precio-oferta"><b>${usd(o.precio)}</b>${enBs && Number(o.precioBs) ? `<small>${bs(o.precioBs)}</small>` : ""}
          ${o.precio > precioC ? `<small class="mas-caro">+${usd(o.precio - precioC)} que tu precio</small>` : o.precio < precioC ? `<small class="mas-barato">${usd(precioC - o.precio)} menos</small>` : ""}</div>
          <button class="boton" data-tomar="${esc(m.id)}" ${m.enCarrera ? "disabled" : ""}>Aceptar</button></div>
      </article>`).join("")
      : `<p class="nota">Si un motorizado propone otro precio, aparece aquí y te avisamos con la corneta. También pueden aceptar tu precio directamente.</p>`;
    pintarFotos(caja);
    $$("[data-tomar]", caja).forEach((b) => (b.onclick = async () => {
      const o = ofertas.lista.find((x) => x.motoUid === b.dataset.tomar);
      const m0 = o && motos.find((x) => x.id === o.motoUid);
      if (!o || !m0) { aviso("Esa oferta ya no está disponible"); return pintarOfertas(); }
      if (!confirm(`¿Aceptar la oferta de ${m0.nombre} por ${usd(o.precio)}${enBs && o.precioBs ? ` (${bs(o.precioBs)})` : ""}?`)) return;
      b.disabled = true;
      try {
        // Datos del motorizado tal como están en su perfil (las reglas lo comprueban).
        const md = await getDoc(doc(db, "motorizados", o.motoUid));
        if (!md.exists()) throw new Error("no existe");
        const m = md.data();
        await updateDoc(doc(db, "carreras", c.id), {
          estado: "aceptada", motoUid: o.motoUid, motoNombre: m.nombre, motoTel: m.telefono || "", motoMoto: [m.moto, m.color].filter(Boolean).join(" · "), motoPlaca: m.placa || "",
          aceptada: serverTimestamp(), precio: o.precio, precioBs: o.precioBs ?? null, contraoferta: true,
        });
      } catch (e) {
        console.error(e); b.disabled = false;
        aviso("No se pudo aceptar: puede que otro motorizado ya tomó tu carrera.");
      }
    }));
  }

  // ---------- SOS: emergencia durante el viaje ----------
  const contactoSos = {
    leer() { try { return JSON.parse(localStorage.getItem("whereapp.contactoSos")) || null; } catch { return null; } },
    guardar(c) { try { localStorage.setItem("whereapp.contactoSos", JSON.stringify(c)); } catch {} },
  };
  // Ventana para guardar el contacto de confianza (nombre y WhatsApp). Devuelve el contacto o null.
  function elegirContacto() {
    return new Promise((resolver) => {
      const k = contactoSos.leer() || {};
      const fondo = document.createElement("div");
      fondo.className = "modal";
      fondo.innerHTML = `<form class="ventana"><h2>${icono("usuario")} Contacto de confianza</h2>
        <p class="nota">Con un toque le mandas tu viaje en vivo por WhatsApp, y en una emergencia (SOS) le llega tu ubicación.</p>
        <label>Nombre<input name="nombre" maxlength="40" required placeholder="Ej.: Mamá" value="${esc(k.nombre || "")}"></label>
        <label>Su WhatsApp<input name="tel" type="tel" inputmode="tel" required placeholder="0414-1234567" value="${esc(k.tel ? "0" + String(k.tel).slice(2, 5) + "-" + String(k.tel).slice(5) : "")}"></label>
        <button class="boton">Guardar</button><button class="boton secundario" type="button" data-no>Cancelar</button></form>`;
      document.body.append(fondo);
      const cerrar = (v) => { fondo.remove(); resolver(v); };
      $("[data-no]", fondo).onclick = () => cerrar(null);
      $("form", fondo).onsubmit = (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        const tel = normalizarTel(f.get("tel") || "");
        const nombre = String(f.get("nombre") || "").trim();
        if (!nombre) return aviso("Escribe el nombre");
        if (!tel) return aviso("Ese número no es válido, ej. 0414-1234567");
        const c = { nombre: nombre.slice(0, 40), tel: tel.replace("+", "") };
        contactoSos.guardar(c);
        aviso(`${c.nombre} es tu contacto de confianza`);
        cerrar(c);
      };
    });
  }
  // Código para subir a la moto: se guarda en el teléfono al pedir; si no está, se lee de la base de datos.
  const pines = new Map();
  function pinDe(c) {
    if (pines.has(c.id)) return pines.get(c.id);
    try { const x = localStorage.getItem("whereapp.pin." + c.id); if (x) { pines.set(c.id, x); return x; } } catch {}
    pines.set(c.id, null);
    getDoc(doc(db, "carreras", c.id, "privado", "pin")).then((d) => {
      if (d.exists() && d.data().pin) { pines.set(c.id, d.data().pin); if (rutaActual === "carrera") vistaCarrera(); }
    }).catch(() => pines.delete(c.id));
    return null;
  }
  function abrirSos(c) {
    const fondo = document.createElement("div");
    fondo.className = "modal";
    let ubic = null; // se llena con tu GPS
    const enlace = new URL(`seguir.html?c=${encodeURIComponent(c.id)}`, location.href).href;
    const texto = () => `NECESITO AYUDA. Voy en una moto de ${NOMBRE}: ${c.motoNombre}, ${c.motoMoto || "moto"}${c.motoPlaca ? `, placa ${c.motoPlaca}` : ""}.`
      + (ubic ? ` Mi ubicación: https://maps.google.com/?q=${ubic.lat},${ubic.lng}` : "")
      + ` Sígueme en vivo: ${enlace}`;
    const pintar = () => {
      const k = contactoSos.leer();
      fondo.innerHTML = `<div class="ventana sos-ventana"><h2>${icono("alerta")} ¿Necesitas ayuda?</h2>
        <a class="boton peligro grande" href="tel:911">${icono("telefono")} Llamar al 911</a>
        ${k ? `<a class="boton" data-wa href="https://wa.me/${k.tel}?text=${encodeURIComponent(texto())}" target="_blank" rel="noopener">${icono("chat")} Avisar a ${esc(k.nombre)} por WhatsApp</a>` : ""}
        <a class="boton secundario" data-wa href="https://wa.me/?text=${encodeURIComponent(texto())}" target="_blank" rel="noopener">${icono("compartir")} Enviar mi ubicación a alguien</a>
        <button class="boton secundario chico" id="contacto-sos">${icono("usuario")} ${k ? "Cambiar contacto de confianza" : "Guardar un contacto de confianza"}</button>
        <p class="nota">${ubic ? "Tu ubicación va en el mensaje." : "Buscando tu ubicación para el mensaje…"} También le avisamos al administrador de ${NOMBRE}.</p>
        <button class="boton secundario" data-no>Cerrar</button></div>`;
      $("[data-no]", fondo).onclick = () => fondo.remove();
      $("#contacto-sos", fondo).onclick = async () => { if (await elegirContacto()) pintar(); };
    };
    document.body.append(fondo);
    pintar();
    if (navigator.vibrate) navigator.vibrate(200);
    const avisarAdmin = () => {
      if (c.sosEnviado) return;
      updateDoc(doc(db, "carreras", c.id), { sos: serverTimestamp(), ...(ubic ? { sosUbic: ubic } : {}) }).catch((e) => console.error(e));
      c.sosEnviado = true;
    };
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(
      (p) => { ubic = { lat: p.coords.latitude, lng: p.coords.longitude }; if (document.body.contains(fondo)) pintar(); avisarAdmin(); },
      () => avisarAdmin(), { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 });
    else avisarAdmin();
  }

  // Perfil del motorizado: datos, seguridad y opiniones de otros clientes.
  async function verPerfil(m, origen = null) {
    if (!m) return;
    const fondo = document.createElement("div");
    fondo.className = "modal";
    // Ficha del motorizado: foto del conductor y de la moto, nombre, modelo y placa.
    fondo.innerHTML = `<div class="ventana perfil-moto">
      <div class="fotos-perfil">
        <figure><div class="foto-perfil" data-foto-moto="${esc(m.id)}">${icono("usuario")}</div><figcaption>Conductor</figcaption></figure>
        <figure><div class="foto-perfil" data-foto-moto="${esc(m.id)}" data-cual="moto">${icono("moto")}</div><figcaption>Moto y placa</figcaption></figure>
      </div>
      <h2 class="perfil-nombre">${esc(m.nombre)}</h2>
      ${m.verificado ? `<p style="text-align:center;margin:0 0 6px"><span class="pildora verificado">${icono("check")} Verificado: el administrador revisó su cédula, su cara y su moto</span></p>` : ""}
      <div class="rating" style="text-align:center">${estrellas(m)}</div>
      <div class="ficha">
        <div class="fila"><span>${icono("usuario")} Nombre</span><b>${esc(m.nombre)}</b></div>
        <div class="fila"><span>${icono("moto")} Moto</span><b>${esc(m.moto || "—")}</b></div>
        ${m.color ? `<div class="fila"><span>${icono("moto")} Color</span><b>${esc(m.color)}</b></div>` : ""}
        <div class="fila"><span>${icono("tarjeta")} Placa</span>${m.placa ? `<b class="placa">${esc(m.placa)}</b>` : "<b>—</b>"}</div>
        <div class="fila"><span>${icono("ruta")} Estado</span><b>${m.enCarrera ? "En una carrera" : "Disponible"}</b></div>
      </div>
      ${insigniasSeguridad(m, 6) ? `<div class="etiquetas" style="justify-content:center">${insigniasSeguridad(m, 6)}</div>` : ""}
      <h3 class="subtitulo-perfil">Opiniones de clientes</h3>
      <div class="opiniones" id="opiniones"><p class="nota">Cargando…</p></div>
      <button class="boton secundario" data-no>Cerrar</button></div>`;
    document.body.append(fondo);
    // La foto del motorizado "vuela" desde la lista hasta su perfil.
    if (origen) volar(origen, fondo.querySelector(".foto-perfil"));
    pintarFotos(fondo);
    const cerrar = () => fondo.remove();
    $("[data-no]", fondo).onclick = cerrar;
    fondo.addEventListener("click", (e) => { if (e.target === fondo) cerrar(); });
    try { $("#opiniones", fondo).innerHTML = listaOpiniones(await leerOpiniones(m.id)); }
    catch (e) { console.error(e); $("#opiniones", fondo).innerHTML = `<p class="nota">No se pudieron cargar las opiniones.</p>`; }
  }

  // ---------- Mi carrera ----------
  function vistaCarrera() {
    const c = carreraActual();
    if (mapa) { mapa.remove(); mapa = null; }
    seguimiento.alMover = null;
    if (!c) {
      const pasadas = carreras.filter((x) => x.estado === "terminada" || x.estado === "cancelada").sort((a, b) => tiempo(b) - tiempo(a)).slice(0, 15);
      $("#vista").innerHTML = `<div class="vacio">${icono("ruta")}No tienes carreras en curso.<br><button class="boton" id="ir-pedir">${icono("moto")} Pedir un mototaxi</button></div>
        ${pasadas.length ? `<h1 class="titulo">${icono("reloj")} Tus viajes</h1><div class="lista">${pasadas.map((x) => `
          <article class="tarjeta"><div class="info">
            <h3>${esc(x.origen.dir)} ${icono("flecha")} ${esc(x.destino.dir)}</h3>
            <p>${fechaTexto(x.creada)} · ${x.km} km · ${usd(x.precio)}${x.precioBs ? ` · ${bs(x.precioBs)}` : ""}${x.paradas?.length ? ` · ${x.paradas.length} parada${x.paradas.length > 1 ? "s" : ""}` : ""}${x.retorno ? " · ida y vuelta" : ""}</p>
            <p>${x.estado === "terminada" ? `<span class="pildora ok">Terminada</span> con ${esc(x.motoNombre || "")}` : `<span class="pildora mal">Cancelada</span>`}</p></div>
            ${x.negocio ? `<p class="nota">${esc(x.negocio.nombre)}: ${esc(resumenPedido(x.pedido))}</p>` : ""}
            <div class="acciones">${x.estado === "terminada" ? `<a class="boton secundario" href="https://wa.me/?text=${encodeURIComponent(textoRecibo(x))}" target="_blank" rel="noopener">${icono("compartir")} Recibo</a>` : ""}
              ${x.negocio ? "" : `<button class="boton secundario" data-repetir="${x.id}">${icono("deshacer")} Repetir</button>`}</div>
          </article>`).join("")}</div>` : ""}`;
      $("#ir-pedir").onclick = () => ir("viaje");
      $$("[data-repetir]").forEach((b) => (b.onclick = () => repetir(carreras.find((x) => x.id === b.dataset.repetir))));
      return;
    }
    if (c.estado === "terminada") return vistaCalificar(c);

    const resumen = `
      <div class="caja">
        <div class="fila"><span>Servicio</span><b>${c.tipo === "mototaxi" ? `${icono("moto")} Mototaxi` : `${icono("paquete")} Delivery`}</b></div>
        ${filasRecorrido(c)}
        ${c.nota ? `<div class="fila"><span>Llevar</span><span>${esc(c.nota)}</span></div>` : ""}
        <div class="fila"><span>Distancia</span><span>${c.km} km</span></div>
        <div class="fila"><span>Precio</span><b>${usd(c.precio)}${c.precioBs ? ` · ${bs(c.precioBs)}` : ""}</b></div>
        ${c.descuento ? `<div class="fila"><span>Descuento</span><b class="texto-descuento">${esc(textoDescuento(c))}</b></div>` : ""}
        <div class="fila"><span>Pago</span><span>${esc((FORMAS_PAGO[c.formaPago] || FORMAS_PAGO.usd).c)}</span></div>
        <div class="fila"><span>Pedida</span><span>${fechaTexto(c.creada)}</span></div>
      </div>`;
    const botonesExtra = `
      <div class="botones apilados">
        ${c.estado === "aceptada" ? `${botonesRapidos(RAPIDOS_CLIENTE)}<button class="boton" id="chat">${icono("chat")} Chat con ${esc(c.motoNombre.split(" ")[0])}<b class="contador" id="chat-sin-leer" ${seguimiento.sinLeer ? "" : "hidden"}>${seguimiento.sinLeer || ""}</b></button>` : ""}
        <button class="boton secundario" id="avisar-contacto">${icono("usuario")} ${contactoSos.leer() ? `Enviar mi viaje a ${esc(contactoSos.leer().nombre)}` : "Avisar a un familiar"}</button>
        <button class="boton secundario" id="compartir">${icono("compartir")} Compartir con un amigo</button>
        ${avisosPosibles() && Notification.permission !== "granted" ? `<button class="boton secundario" id="activar-avisos">${icono("campana")} Ver en notificaciones</button>` : ""}
      </div>`;

    // Pedido de un negocio: llamar al negocio y, cuando un motorizado acepta, mandarle el pedido por WhatsApp con sus datos.
    const waNegocio = c.negocio && numeroWhatsapp(c.negocio.telefono);
    const cajaNegocio = c.negocio ? `
      <article class="tarjeta tarjeta-negocio caja-negocio-carrera">
        <div class="info"><h3>${icono("carrito")} ${esc(c.negocio.nombre)}</h3>
          <ul class="items-pedido">${(c.pedido || []).map((x) => `<li><b>${x.c} ×</b> ${esc(x.n)} <span>${usd(x.p * x.c)}</span></li>`).join("")}</ul>
          <p class="total-productos">Productos: <b>${dosMonedas(c.totalProductos ?? totalPedido(c.pedido))}</b> <small>(se los pagas al negocio)</small></p>
          <p class="nota">Al motorizado le pagas solo el envío: <b>${usd(c.precio)}${c.precioBs ? ` · ${bs(c.precioBs)}` : ""}</b>.</p></div>
        ${pagoMovilNegocio(c)}
        <div class="acciones">
          ${c.estado === "aceptada" && waNegocio ? `<a class="boton verde" id="enviar-pedido" href="${esc(enlaceWhatsapp(waNegocio, mensajePedido(c)))}" target="_blank" rel="noopener">${icono("chat")} Enviar pedido por WhatsApp</a>` : ""}
          <a class="boton secundario" href="tel:${esc(c.negocio.telefono)}">${icono("telefono")} Llamar al negocio</a></div>
        ${c.estado === "esperando" ? `<p class="nota">Cuando un motorizado acepte, aquí te sale el botón para enviarle el pedido al negocio por WhatsApp, con el nombre y el teléfono del motorizado que va a retirar.</p>` : ""}
      </article>` : "";

    const pin = c.conPin && !c.recogido ? pinDe(c) : null;
    const cajaPin = c.conPin && !c.recogido ? `<div class="caja-pin"><span>${icono("escudo")} Tu código para subir</span><b>${pin ? esc(pin.split("").join(" ")) : "· · · ·"}</b>
      <small>El motorizado te lo va a pedir cuando te montes. Si no te lo pide o no coincide la placa, no te montes.</small></div>` : "";
    if (c.estado === "esperando") {
      $("#vista").innerHTML = `${c._pendiente ? `<div class="banner-aviso sin-senal">${icono("alerta")}<span><b>Sin señal: tu pedido todavía no se envió.</b> Se envía solo apenas vuelva la conexión. No cierres la app.</span></div>` : ""}
        <div class="estado-carrera"><div class="grande latido">${icono("moto")}</div>
          <h2>${c.paraMoto ? `Esperando a que ${esc(c.paraMotoNombre)} acepte…` : "Buscando motorizado…"}</h2>
          <p class="nota">Te avisamos apenas un motorizado acepte. Puedes dejar esta pantalla abierta.</p></div>
        ${cajaPin}
        ${c.ofertaCliente ? `<h2 class="subtitulo-ofertas">${icono("dinero")} Ofertas de motorizados</h2><div class="lista" id="ofertas"></div>` : ""}
        ${cajaNegocio}
        ${botonesExtra}
        ${resumen}
        <button class="boton peligro" id="cancelar">Cancelar carrera</button>`;
      pintarOfertas();
    } else {
      const m = (seguimiento.motoUid === c.motoUid && seguimiento.moto) || motos.find((x) => x.id === c.motoUid) || {};
      $("#vista").innerHTML = `
        <div class="vivo" id="vivo"></div>
        <article class="tarjeta-moto-y" id="tarjeta-moto">
          <div class="fotos-moto-y">
            <figure><div class="foto-grande-y" data-foto-moto="${c.motoUid}">${icono("usuario")}</div><figcaption>Conductor</figcaption></figure>
            <figure><div class="foto-grande-y" data-foto-moto="${c.motoUid}" data-cual="moto">${icono("moto")}</div><figcaption>Su moto</figcaption></figure>
          </div>
          <h3>${esc(c.motoNombre)}${m.verificado ? ` <span class="pildora verificado">${icono("check")} Verificado</span>` : ""}</h3>
          <p>${icono("moto")} ${esc(c.motoMoto || "")}</p>
          ${c.motoPlaca ? `<div class="placa-grande" aria-label="Placa">${esc(c.motoPlaca)}</div>` : ""}
          ${m.ratingCount ? `<span class="rating">${estrellas(m)}</span>` : ""}
          <p class="nota">Antes de montarte, revisa que la cara, la moto y la placa coincidan.</p>
          <div class="botones"><a class="boton" href="tel:${esc(c.motoTel)}">${icono("telefono")} Llamar a ${esc(c.motoNombre.split(" ")[0])}</a>
            <button class="boton secundario" id="perfil-carrera">${icono("usuario")} Ver perfil y opiniones</button></div>
        </article>
        ${cajaPin}
        ${c.formaPago === "pagomovil" ? tarjetaPagoMovil(c) : ""}
        <div class="mapa-vivo-caja">
          <div class="mapa grande" id="mapa"></div>
          <div class="mapa-estado" id="mapa-estado"></div>
          <button class="boton secundario chico seguir-moto" id="seguir-moto">${icono("moto")} Seguir la moto</button>
          <button class="boton-sos" id="sos" aria-label="Emergencia">SOS</button>
        </div>
        <p class="nota leyenda-mapa"><i class="linea-camino"></i> camino que va a tomar · <i class="linea-rastro"></i> por dónde ha venido</p>
        ${cajaNegocio}
        ${botonesExtra}
        ${resumen}
        <button class="boton peligro" id="cancelar">Cancelar carrera</button>`;
      mapa = nuevoMapa("mapa", "", { yo: true });
      const limites = marcarRecorrido(mapa, c);
      mapa.fitBounds(limites.pad(0.3), { animate: false });
      // El mapa va antes de la tarjeta del motorizado: es lo primero que se quiere ver.
      $("#vivo").after($(".mapa-vivo-caja"), $(".leyenda-mapa"));
      let marcaMoto = null, centrado = false, siguiendo = true, animando = null;
      const camino = L.polyline([], { color: colorMarca(), weight: 5, opacity: 0.85, dashArray: "2 9", lineCap: "round" }).addTo(mapa);
      const rastro = L.polyline([], { color: "#60a5fa", weight: 5, opacity: 0.8, className: "estela", lineCap: "round" }).addTo(mapa);
      const botonSeguir = $("#seguir-moto");
      const pintarSeguir = () => botonSeguir.classList.toggle("activo", siguiendo);
      botonSeguir.onclick = () => { siguiendo = !siguiendo; pintarSeguir(); if (siguiendo) encuadrarMoto(true); };
      // Si mueves el mapa con el dedo, deja de seguir a la moto (con el botón vuelve a seguirla).
      mapa.on("dragstart", () => { siguiendo = false; pintarSeguir(); });
      pintarSeguir();
      const encuadrarMoto = (animar) => {
        if (!marcaMoto) return;
        const meta = c.recogido ? c.destino : c.origen;
        mapa.fitBounds(L.latLngBounds([marcaMoto.getLatLng(), [meta.lat, meta.lng]]).pad(0.35), { animate: animar, maxZoom: 17 });
      };
      // La moto se desliza de su posición anterior a la nueva en vez de saltar.
      const deslizar = (desde, hasta) => {
        cancelAnimationFrame(animando);
        const t0 = performance.now();
        const paso = (t) => {
          const k = Math.min(1, (t - t0) / 900);
          marcaMoto.setLatLng([desde.lat + (hasta.lat - desde.lat) * k, desde.lng + (hasta.lng - desde.lng) * k]);
          if (k < 1) animando = requestAnimationFrame(paso);
        };
        animando = requestAnimationFrame(paso);
      };
      seguimiento.alMover = (info, u) => {
        if (!$("#vivo")) return;
        $("#vivo").innerHTML = tarjetaVivo(info);
        if (!u || !mapa) { $("#mapa-estado").innerHTML = `${icono("reloj")} Esperando la ubicación de la moto…`; return; }
        // Rastro: las posiciones por donde ha pasado desde que aceptó.
        const r = seguimiento.rastro;
        const ult = r[r.length - 1];
        if (!ult || lineaRecta(ult, u) > 0.01) { r.push({ lat: u.lat, lng: u.lng, t: Date.now() }); seguimiento.movido = Date.now(); }
        rastro.setLatLngs(r.map((p) => [p.lat, p.lng]));
        // Camino que le falta (por calles), si ya se calculó.
        const real = seguimiento.memoria.real;
        camino.setLatLngs(real && real.linea && !info.llego ? real.linea : []);
        if (!marcaMoto) { marcaMoto = L.marker([u.lat, u.lng], { icon: ICONOS.moto, zIndexOffset: 1000 }).addTo(mapa); marcaMoto.getElement()?.classList.add("moto-viva"); }
        else { const a = marcaMoto.getLatLng(); if (a.lat !== u.lat || a.lng !== u.lng) deslizar(a, u); }
        if (!centrado) { mapa.fitBounds(limites.extend([u.lat, u.lng]).pad(0.3), { animate: false }); centrado = true; }
        else if (siguiendo) encuadrarMoto(true);
        // Estado: hace cuánto se actualizó y si está detenido.
        const edad = Math.round((Date.now() - (fecha(u.t) || new Date()).getTime()) / 1000);
        const quieto = seguimiento.movido ? Math.round((Date.now() - seguimiento.movido) / 60000) : 0;
        $("#mapa-estado").innerHTML = info.llego ? `${icono("check")} Llegó al punto A`
          : quieto >= 2 ? `${icono("alerta")} Detenido hace ${quieto} min`
          : `<i class="en-vivo"></i> ${edad < 60 ? "En vivo" : `Ubicación de hace ${Math.round(edad / 60)} min`}`;
        $("#mapa-estado").classList.toggle("alerta", quieto >= 2 && !info.llego);
      };
      seguimiento.alMover(seguimiento.info || progreso(c, null), seguimiento.ubic);
      pintarFotos($("#tarjeta-moto"));
      if ($("#perfil-carrera")) $("#perfil-carrera").onclick = () => verPerfil({ nombre: c.motoNombre, moto: c.motoMoto, placa: c.motoPlaca, ...m, id: c.motoUid, enCarrera: true });
      $("#sos").onclick = () => abrirSos(c);
    }
    $("#compartir").onclick = () => compartirCarrera(c, cliente.nombre);
    $("#avisar-contacto").onclick = async () => {
      const k = contactoSos.leer() || (await elegirContacto());
      if (!k) return;
      const enlace = new URL(`seguir.html?c=${encodeURIComponent(c.id)}`, location.href).href;
      const texto = `Hola ${k.nombre}, voy en un ${c.tipo === "mototaxi" ? "mototaxi" : "pedido"} de ${NOMBRE}${c.motoNombre ? ` con ${c.motoNombre}${c.motoPlaca ? `, placa ${c.motoPlaca}` : ""}` : ""}. Sígueme en vivo aquí: ${enlace}`;
      window.open(enlaceWhatsapp(k.tel, texto), "_blank");
    };
    $$("[data-rapido-ya]").forEach((b) => (b.onclick = async () => {
      b.disabled = true;
      if (await enviarMensaje(c.id, usuario.uid, cliente.nombre, b.dataset.rapidoYa)) { vibrar(10); aviso(`Enviado: «${b.dataset.rapidoYa}»`); }
      b.disabled = false;
    }));
    if ($("#chat")) $("#chat").onclick = () => abrirChat(c.id, usuario.uid, cliente.nombre, c.motoNombre.split(" ")[0]);
    const av = $("#activar-avisos");
    if (av) av.onclick = async () => { await pedirPermisoAvisos(); vistaCarrera(); };
    $("#cancelar").onclick = async () => {
      const motivo = await elegirMotivo("¿Por qué cancelas?", MOTIVOS_CLIENTE);
      if (!motivo) return;
      try {
        await updateDoc(doc(db, "carreras", c.id), { estado: "cancelada", cancelacion: { por: "cliente", motivo, fecha: new Date() } });
        aviso("Carrera cancelada");
      } catch { aviso("No se pudo cancelar: puede que la carrera ya haya cambiado. Revisa «Mi carrera»."); }
    };
  }

  // Carga los mismos puntos de un viaje anterior. Si su motorizado está disponible, se le pide a él.
  function repetir(x) {
    if (pedido.negocio) limpiarEncargo();   // si dejó un pedido de tienda a medias, no borra el viaje que se va a cargar
    const pts = [x.origen, ...(x.paradas || []), x.destino];
    Object.assign(pedido, {
      puntos: pts.map((p) => L.latLng(p.lat, p.lng)), refs: pts.map((p) => p.dir || ""),
      retorno: !!x.retorno, agregando: false, km: null, linea: null, nota: x.nota || "",
      oferta: null, ofertaBs: null, ofertaTocada: false, paradaPendiente: false, filaNueva: null,
    });
    const m = motos.find((y) => y.id === x.motoUid);
    pedido.para = m ? { id: m.id, nombre: m.nombre } : null;
    recalcular().then(() => { if (enPedido()) vistaPedir(); });
    if (m) ir("pedir");
    else { aviso("Tu viaje ya está cargado: publícalo con tu precio"); ir("publicar"); }
  }

  // Tarjeta grande con los minutos que faltan y la barra A → B con la moto avanzando.
  const tarjetaVivo = (info) => `
    <div class="vivo-cabeza"><span class="vivo-punto"></span>En vivo</div>
    <h2>${esc(info.titulo)}</h2>
    <div class="vivo-tiempo">${info.llego ? "¡Está afuera!" : info.min == null ? `${icono("reloj")}` : info.min === 0 ? "¡Ya llega!" : `${info.min}<small> min</small>`}</div>
    <p class="nota">${esc(info.detalle)}</p>
    <div class="pista"><i class="letra-a">A</i><div class="carril"><b style="width:${info.pct}%"></b><span class="moto-pista" style="left:${info.pct}%">${icono("moto")}</span></div><i class="letra-b">B</i></div>`;

  function vistaCalificar(c) {
    let puntos = 5, seguro = null, enviada = false;
    const buenos = new Set(), malos = new Set();
    const quien = esc(String(c.motoNombre).split(" ")[0]);
    $("#vista").innerHTML = `
      <div class="estado-carrera"><div class="grande">${icono("escudo")}</div><h2>¡Llegaste! ¿Fue un viaje seguro con ${quien}?</h2>
        <p class="nota">Tu opinión ayuda a que todos viajen seguros en El Moján.</p></div>
      <div class="caja calificar">
        <label>¿Te sentiste seguro en el viaje?</label>
        <div class="si-no" id="seguro">
          <button data-s="si">${icono("escudo")} Sí, seguro</button>
          <button data-s="no">${icono("alerta")} No</button>
        </div>
        <label>¿Cómo calificas el viaje?</label>
        <div class="estrellas" id="estrellas">${[1, 2, 3, 4, 5].map((n) => `<button data-n="${n}" aria-label="${n} estrellas">${icono("estrella")}</button>`).join("")}</div>
        <label>¿Qué hizo bien ${quien}?</label>
        <div class="chips-calif" id="buenos">${ASPECTOS.buenos.map((a) => `<button data-k="${a.k}">${icono("check")} ${esc(a.t)}</button>`).join("")}</div>
        <button type="button" class="boton secundario chico" id="abrir-reporte">${icono("alerta")} Reportar un problema</button>
        <label id="titulo-malos" hidden>¿Algo que reportar? <small class="nota">(lo ve solo el administrador)</small></label>
        <div class="chips-calif malos" id="malos" hidden>${ASPECTOS.malos.map((a) => `<button data-k="${a.k}">${icono("alerta")} ${esc(a.t)}</button>`).join("")}</div>
        <label for="comentario">Comentario (opcional)</label>
        <textarea id="comentario" placeholder="Cuéntanos cómo te fue"></textarea>
        <button class="boton" id="calificar">Enviar calificación</button>
        <button class="boton secundario" id="omitir">Ahora no</button>
      </div>`;
    const pintar = () => $$("#estrellas button").forEach((b) => b.classList.toggle("on", Number(b.dataset.n) <= puntos));
    $$("#estrellas button").forEach((b) => (b.onclick = () => {
      puntos = Number(b.dataset.n); pintar();
      $$("#estrellas button").forEach((x, i) => {
        x.classList.remove("salta");
        if (i < puntos) { void x.offsetWidth; x.style.animationDelay = `${i * 50}ms`; x.classList.add("salta"); }
      });
    }));
    pintar();
    $$("#seguro button").forEach((b) => (b.onclick = () => {
      seguro = b.dataset.s === "si";
      $$("#seguro button").forEach((x) => x.classList.toggle("on", x === b));
      // Si no se sintió seguro, se resalta la parte de reportar.
      $("#malos").classList.toggle("resaltar", !seguro);
      if (!seguro) abrirReporte();
      if (!seguro) { if (puntos > 3) { puntos = 2; pintar(); } $("#titulo-malos").scrollIntoView({ behavior: "smooth", block: "center" }); }
    }));
    const abrirReporte = () => { $("#malos").hidden = false; $("#titulo-malos").hidden = false; $("#abrir-reporte").hidden = true; };
    $("#abrir-reporte").onclick = abrirReporte;
    const alternar = (caja, conjunto) => $$(`#${caja} button`).forEach((b) => (b.onclick = () => {
      conjunto.has(b.dataset.k) ? conjunto.delete(b.dataset.k) : conjunto.add(b.dataset.k);
      b.classList.toggle("on", conjunto.has(b.dataset.k));
    }));
    alternar("buenos", buenos); alternar("malos", malos);
    $("#calificar").onclick = async () => {
      if (seguro === null) { $("#seguro").classList.add("falta"); setTimeout(() => $("#seguro").classList.remove("falta"), 600); return aviso("Dinos si te sentiste seguro en el viaje"); }
      $("#calificar").disabled = true;
      try {
        // Si la reseña ya se guardó en un intento anterior, no se repite.
        if (!enviada) {
          // Su id es el de la carrera: así no se puede reseñar dos veces el mismo viaje.
          try {
            await setDoc(doc(db, "resenas", c.id), {
              motoUid: c.motoUid, motoNombre: c.motoNombre, carreraId: c.id,
              clienteUid: usuario.uid, clienteNombre: cliente.nombre,
              estrellas: puntos, comentario: $("#comentario").value.trim().slice(0, 500), aprobada: false, fecha: serverTimestamp(),
              seguro, buenos: [...buenos], malos: [...malos],
            });
          } catch (e) {
            // Ya existía (se envió en un intento anterior): se sigue y se marca como calificada.
            if (e.code !== "permission-denied") throw e;
          }
          enviada = true;
        }
        await updateDoc(doc(db, "carreras", c.id), { calificada: true });
        aviso(seguro ? "¡Gracias por calificar!" : "Gracias por avisarnos. El administrador revisará tu reporte.");
        if (rutaActual === "carrera") ir("inicio");   // si ya se fue a otra pestaña, no se le cambia
      } catch (e) {
        console.error(e);
        $("#calificar").disabled = false;
        aviso(bloqueado ? textoBloqueo() : "No se pudo enviar. Revisa tu internet e intenta de nuevo.");
      }
    };
    $("#omitir").onclick = async () => { await updateDoc(doc(db, "carreras", c.id), { calificada: true }).catch(() => {}); if (rutaActual === "carrera") ir("inicio"); };
  }

  // ---------- Seguimiento en vivo: widget flotante y aviso en la barra de notificaciones ----------
  const seguimiento = { id: null, motoUid: null, quitar: null, quitarChat: null, sinLeer: 0, ubic: null, info: null, memoria: {}, alMover: null, ultimoAviso: "", rastro: [], movido: 0 };
  const avisosPosibles = () => "Notification" in window && "serviceWorker" in navigator;

  async function pedirPermisoAvisos() {
    if (!avisosPosibles() || Notification.permission !== "default") return;
    try { await Notification.requestPermission(); } catch {}
    if (usuario) activarPush(usuario.uid, "cliente");
  }

  const notificarCarrera = (...a) => notificar(...a);
  async function notificar(titulo, cuerpo, { sonar = false, carrera = null } = {}) {
    if (sonar) sonarAlerta();
    if (!avisosPosibles() || Notification.permission !== "granted") return;
    const reg = (await registroSw) || (await navigator.serviceWorker.ready.catch(() => null));
    if (!reg) return;
    const clave = titulo + cuerpo;
    if (clave === seguimiento.ultimoAviso && !sonar) return;
    if (!sonar) seguimiento.ultimoAviso = clave;
    // Las alertas (aceptó, llegó, terminó, mensaje) van aparte para que la actualización silenciosa del recorrido no las tape.
    reg.showNotification(titulo, {
      body: cuerpo, tag: sonar ? "whereapp-alerta" : "whereapp-carrera", renotify: sonar, silent: !sonar, requireInteraction: sonar,
      icon: "icono-192.png", badge: "icono-192.png",
      // Viaje en curso: botones para llamar al motorizado y compartir el viaje sin abrir la app.
      ...(carrera && !sonar ? {
        actions: [{ action: "llamar", title: "Llamar" }, { action: "compartir", title: "Compartir" }],
        data: { url: location.href.split("#")[0], tel: carrera.motoTel || "",
          compartir: `https://wa.me/?text=${encodeURIComponent(`Sigue mi viaje en ${NOMBRE}: ${new URL(`seguir.html?c=${encodeURIComponent(carrera.id)}`, location.href).href}`)}` },
      } : { data: { url: location.href.split("#")[0] } }),
      vibrate: sonar ? [200, 100, 200] : undefined,
    }).catch(() => {});
  }
  async function cerrarNotificacion() {
    const reg = await registroSw;
    if (!reg) return;
    (await reg.getNotifications({ tag: "whereapp-carrera" }).catch(() => [])).forEach((n) => n.close());
  }

  // Se llama cada vez que cambian las carreras del cliente.
  function actualizarSeguimiento(antes) {
    const c = carreraActual();
    const enCurso = c && c.estado === "aceptada";
    if (!enCurso || seguimiento.id !== c.id || seguimiento.motoUid !== c.motoUid) {
      if (seguimiento.quitar) seguimiento.quitar();
      if (seguimiento.quitarChat) seguimiento.quitarChat();
      Object.assign(seguimiento, { id: null, motoUid: null, quitar: null, quitarChat: null, sinLeer: 0, ubic: null, info: null, memoria: {}, rastro: [], movido: 0 });
    }
    if (enCurso && !seguimiento.id) {
      Object.assign(seguimiento, { id: c.id, motoUid: c.motoUid });
      // Ubicación en vivo (cada pocos segundos) en "ubicaciones"; si aún no hay, la de la ficha del motorizado.
      let vivo = null, ficha = null;
      const elegir = () => {
        const tv = vivo && (fecha(vivo.t) || 0), tf = ficha && (fecha(ficha.t) || 0);
        seguimiento.ubic = vivo && (!ficha || tv >= tf) ? vivo : ficha;
        refrescarVivo();
      };
      const q1 = onSnapshot(doc(db, "motorizados", c.motoUid), (s) => {
        ficha = (s.data() && s.data().ubicacion) || null;
        seguimiento.moto = s.data() || null;   // datos completos (pago móvil, calificación) aunque ya no salga en la lista
        elegir();
      });
      const q2 = onSnapshot(doc(db, "ubicaciones", c.motoUid), (s) => { vivo = s.exists() ? s.data() : null; elegir(); }, () => {});
      seguimiento.quitar = () => { q1(); q2(); };
      // Chat: contador de mensajes sin leer y aviso si la app está en segundo plano.
      seguimiento.quitarChat = escucharChat(c.id, usuario.uid, (msgs, sinLeer) => {
        const nuevo = sinLeer > seguimiento.sinLeer;
        seguimiento.sinLeer = sinLeer;
        const b = $("#chat-sin-leer");
        if (b) { b.hidden = !sinLeer; b.textContent = sinLeer; }
        const ult = msgs[msgs.length - 1];
        if (nuevo && ult && ult.de !== usuario.uid) {
          if (document.hidden) notificar(`Mensaje de ${c.motoNombre.split(" ")[0]}`, ult.texto, { sonar: true });
          else if (!$(".chat")) aviso(`${c.motoNombre.split(" ")[0]}: ${ult.texto}`);
        }
      });
      // Solo suena si se vio el cambio en vivo (no cada vez que se abre la app con la carrera ya aceptada).
      if (antes && antes.id === c.id && antes.estado === "esperando") notificar(`¡${c.motoNombre.split(" ")[0]} aceptó tu carrera!`, `${c.motoMoto || "Moto"}${c.motoPlaca ? ` · Placa ${c.motoPlaca}` : ""}`, { sonar: true });
    }
    if (c && c.estado === "terminada" && antes && antes.estado === "aceptada") {
      notificar("¡Llegaste a tu destino!", `Toca para calificar a ${c.motoNombre.split(" ")[0]}`, { sonar: true });
    }
    // La notificación fija del viaje solo vive mientras está aceptada (si el motorizado la soltó o terminó, se quita).
    if (!c || c.estado !== "aceptada") cerrarNotificacion();
    refrescarVivo();
  }

  // Recalcula cuánto falta y lo muestra en el widget, en "Mi carrera" y en la barra de notificaciones.
  // Cada 20 s se repinta el estado (para que "detenido hace X min" avance aunque la moto no mande ubicación).
  setInterval(() => { if (rutaActual === "carrera" && seguimiento.alMover) refrescarVivo(); }, 20000);
  function refrescarVivo() {
    const c = carreraActual();
    const w = $("#widget");
    if (!c || (c.estado !== "aceptada" && c.estado !== "esperando")) { w.hidden = true; document.body.classList.remove("con-widget"); return; }
    if (c.estado === "aceptada") {
      // Si el motorizado ya recogió, la memoria del tramo A se reinicia para el tramo B.
      if (seguimiento.memoria.recogido !== !!c.recogido) seguimiento.memoria = { recogido: !!c.recogido };
      seguimiento.info = progreso(c, seguimiento.ubic, seguimiento.memoria);
      afinarEta(c, seguimiento.ubic, seguimiento.memoria, refrescarVivo);
      // A menos de ~80 m del punto A: suena y avisa (aunque el motorizado no haya tocado «Llegué»).
      const inf = seguimiento.info;
      if (!c.recogido && !c.llegoEn && inf && inf.km != null && inf.km < 0.08 && seguimiento.avisoCerca !== c.id) {
        seguimiento.avisoCerca = c.id;
        const quien = String(c.motoNombre || "Tu motorizado").split(" ")[0];
        isla(`¡${quien} ya está llegando!`, c.negocio ? "Está por llegar al negocio" : "Sal y busca la moto con la placa " + (c.motoPlaca || ""), icono("campana"));
        notificar(`¡${quien} ya está llegando!`, c.motoPlaca ? `Placa ${c.motoPlaca}` : "Prepárate para salir", { sonar: true });
      }
    }
    const info = c.estado === "aceptada" ? seguimiento.info : { titulo: c.paraMoto ? `Esperando a ${c.paraMotoNombre}` : "Buscando motorizado…", detalle: "Te avisamos apenas acepten", pct: null, min: null };
    const visible = rutaActual !== "carrera";
    w.hidden = !visible;
    document.body.classList.toggle("con-widget", visible);
    w.innerHTML = `
      <div class="widget-icono ${c.estado === "esperando" ? "latido" : ""}">${icono("moto")}</div>
      <div class="widget-texto"><b>${esc(info.titulo)}</b><small>${esc(info.detalle)}</small>
        <div class="barra-progreso ${info.pct == null ? "buscando" : ""}"><i style="width:${info.pct ?? 30}%"></i></div></div>
      ${info.min ? `<div class="widget-min">${info.min}<small>min</small></div>` : ""}`;
    if (c.estado === "aceptada") {
      if (seguimiento.alMover) seguimiento.alMover(info, seguimiento.ubic);
      // "(NN%)" al final: la APK lo dibuja como barra de progreso en la notificación del viaje.
      notificar(info.titulo, `${info.detalle}${c.motoPlaca ? ` · Placa ${c.motoPlaca}` : ""}${info.pct != null ? ` (${Math.round(info.pct)}%)` : ""}`, { carrera: c });
    }
  }

  // Una vez al día se anota que usó Whereapp y si fue desde la app instalada (APK) o desde la página.
  function marcarUso() {
    const hoy = hoyLocal(), app = enApp();
    try { if (localStorage.getItem("whereapp.uso") === `${hoy}:${app}`) return; } catch {}
    setDoc(doc(db, "clientes", usuario.uid), { ultimaVez: serverTimestamp(), ...(app ? { enApp: true } : {}) }, { merge: true })
      .then(() => { try { localStorage.setItem("whereapp.uso", `${hoy}:${app}`); } catch {} }).catch(() => {});
  }
  function contarVisita() {
    try { if (sessionStorage.getItem("whereapp.visita")) return; sessionStorage.setItem("whereapp.visita", "1"); } catch {}
    const hoy = hoyLocal();
    setDoc(doc(db, "stats", "visitas"), { total: increment(1), dias: { [hoy]: increment(1) } }, { merge: true }).catch(() => {});
  }
}
