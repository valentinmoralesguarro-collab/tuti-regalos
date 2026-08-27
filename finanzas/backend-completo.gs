/* =============================================================================
   ECOSISTEMA UNIFICADO: FINANZAS PERSONALES + TALLER 3D + TIENDA "TUTI REGALOS"
   =============================================================================
   - Mantiene el 100% de tus finanzas personales y el Webhook de Twilio WhatsApp.
   - Agrega gestión de productos 3D, stock de filamentos y pedidos del taller.
   - Sincronización automática de ventas y gastos con 1 solo clic.
   ============================================================================= */

var SPREADSHEET_ID = '14zUGo4gRvKRSnZVvDErjB29SX7agH0NrrRWsLGimm_Y';
var CLIENT_ID = '114555348675-l9pab7nv25nn1ios3ua0uas2n1qeae94.apps.googleusercontent.com';
var AUTORIZADOS = ['valentinmoralesguarro@gmail.com'];

// Nombres de Hojas de Finanzas Personales (Existentes)
var SHEET_MOVIMIENTOS = 'Movimientos';
var SHEET_CATEGORIAS  = 'Categorias';
var SHEET_CUENTAS     = 'Cuentas';
var SHEET_OBJETIVOS   = 'Objetivos';

// Nombres de Hojas de Negocio 3D (Tuti Regalos)
var SHEET_PRODUCTOS_3D  = 'Productos_3D';
var SHEET_FILAMENTOS_3D = 'Filamentos_3D';
var SHEET_PEDIDOS_3D    = 'Pedidos_3D';

// Categorías nativas de Tuti Regalos para Finanzas
var CAT_TUTI_INGRESO = 'cat_mt6c4eo3_98gokq'; // Tuti Regalos 🤓 (Ventas)
var CAT_TUTI_GASTO   = 'cat_mt6c17w5_sbvped'; // Tuti Regalos 🤖 (Insumos / Filamentos)

/* ==========================================================
   HELPER CONEXIÓN A PLANILLA
   ========================================================== */
function getSS() {
  if (SPREADSHEET_ID && SPREADSHEET_ID !== '') {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

/* ==========================================================
   ROUTER: doGet
   ========================================================== */
function doGet(e) {
  try {
    ensureSheets();
    if (e && e.parameter && e.parameter.Body) {
      return handleTwilio(e.parameter.Body);
    }
    
    // Soporte para cargar catálogo de tienda vía GET rápido si se desea
    if (e && e.parameter && e.parameter.action === 'getStoreCatalog') {
      var ss = getSS();
      var productos = getSheetData(ss, SHEET_PRODUCTOS_3D).filter(function(p) {
        return p.publicadoTienda === true || p.publicadoTienda === 'true' || p.publicadoTienda === 1;
      });
      return jsonResponse({ ok: true, productos: productos });
    }

    return ContentService.createTextOutput('Tuti Regalos & Finanzas Backend Online ✅');
  } catch (err) {
    return ContentService.createTextOutput('Error: ' + err.message);
  }
}

/* ==========================================================
   ROUTER: doPost (Twilio WhatsApp + Finanzas + Taller + Tienda)
   ========================================================== */
function doPost(e) {
  try {
    ensureSheets();

    // 1. Mensajes de WhatsApp (Twilio)
    var twilioBody = null;
    if (e && e.parameter && e.parameter.Body) {
      twilioBody = e.parameter.Body;
    } else if (e && e.parameter && e.parameter.body) {
      twilioBody = e.parameter.body;
    } else if (e && e.postData && e.postData.contents) {
      var raw = String(e.postData.contents);
      if (raw.indexOf('Body=') !== -1 || raw.indexOf('body=') !== -1) {
        var match = raw.match(/(?:^|&)(?:Body|body)=([^&]*)/i);
        if (match && match.length > 1) {
          twilioBody = decodeURIComponent(match[1].replace(/\+/g, ' '));
        }
      }
    }

    if (twilioBody) {
      return handleTwilio(twilioBody);
    }

    // 2. Peticiones de las Web Apps (JSON)
    var payload = {};
    if (e && e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    }

    var action = payload.action;
    var ss = getSS();
    var userEmail = AUTORIZADOS[0];

    // --------------------------------------------------------
    // A. MÓDULO PÚBLICO: TIENDA "TUTI REGALOS"
    // --------------------------------------------------------
    if (action === 'getStoreCatalog') {
      var allProducts = getSheetData(ss, SHEET_PRODUCTOS_3D);
      var storeProducts = allProducts.filter(function(p) {
        return p.publicadoTienda === true || p.publicadoTienda === 'true' || p.publicadoTienda === 1;
      });
      return jsonResponse({ ok: true, productos: storeProducts });
    }

    if (action === 'createOrderFromStore') {
      var orderData = payload.order || {};
      orderData.id = orderData.id || ('ped_' + Date.now().toString(36));
      orderData.fecha = orderData.fecha || Utilities.formatDate(new Date(), "America/Argentina/San_Juan", "yyyy-MM-dd HH:mm");
      orderData.estado = 'Pendiente';
      orderData.sincronizadoFinanzas = false;
      orderData.createdAt = Date.now();
      
      appendRow(ss, SHEET_PEDIDOS_3D, orderData);
      return jsonResponse({ ok: true, orderId: orderData.id });
    }

    // --------------------------------------------------------
    // B. MÓDULO PRIVADO: TALLER DE IMPRESIÓN 3D
    // --------------------------------------------------------
    if (action === 'getWorkshopData') {
      return jsonResponse({
        ok: true,
        productos: getSheetData(ss, SHEET_PRODUCTOS_3D),
        filamentos: getSheetData(ss, SHEET_FILAMENTOS_3D),
        pedidos: getSheetData(ss, SHEET_PEDIDOS_3D),
        cuentas: getSheetData(ss, SHEET_CUENTAS)
      });
    }

    // Productos 3D (CRUD)
    if (action === 'saveProduct') {
      var prod = payload.product;
      if (!prod.id) {
        prod.id = 'prod_' + Date.now().toString(36);
        prod.createdAt = Date.now();
        appendRow(ss, SHEET_PRODUCTOS_3D, prod);
      } else {
        updateRowById(ss, SHEET_PRODUCTOS_3D, prod.id, prod);
      }
      return jsonResponse({ ok: true, product: prod });
    }

    if (action === 'toggleProductPublish') {
      var prodId = payload.id;
      var published = payload.publicadoTienda;
      updateRowFieldById(ss, SHEET_PRODUCTOS_3D, prodId, 'publicadoTienda', published);
      return jsonResponse({ ok: true });
    }

    if (action === 'deleteProduct') {
      deleteRowById(ss, SHEET_PRODUCTOS_3D, payload.id);
      return jsonResponse({ ok: true });
    }

    // Filamentos 3D (CRUD)
    if (action === 'saveFilament') {
      var fil = payload.filament;
      if (!fil.id) {
        fil.id = 'fil_' + Date.now().toString(36);
        fil.createdAt = Date.now();
        fil.pesoRestanteGramos = fil.pesoRestanteGramos || fil.pesoTotalGramos || 1000;
        fil.costoPorGramo = fil.pesoTotalGramos > 0 ? (fil.costoBobina / fil.pesoTotalGramos) : 0;
        appendRow(ss, SHEET_FILAMENTOS_3D, fil);
      } else {
        fil.costoPorGramo = fil.pesoTotalGramos > 0 ? (fil.costoBobina / fil.pesoTotalGramos) : 0;
        updateRowById(ss, SHEET_FILAMENTOS_3D, fil.id, fil);
      }
      return jsonResponse({ ok: true, filament: fil });
    }

    if (action === 'updateFilamentWeight') {
      var filId = payload.id;
      var newWeight = payload.pesoRestanteGramos;
      updateRowFieldById(ss, SHEET_FILAMENTOS_3D, filId, 'pesoRestanteGramos', newWeight);
      return jsonResponse({ ok: true });
    }

    if (action === 'deleteFilament') {
      deleteRowById(ss, SHEET_FILAMENTOS_3D, payload.id);
      return jsonResponse({ ok: true });
    }

    // Pedidos 3D (CRUD)
    if (action === 'saveOrder') {
      var ord = payload.order;
      if (!ord.id) {
        ord.id = 'ped_' + Date.now().toString(36);
        ord.createdAt = Date.now();
        ord.fecha = Utilities.formatDate(new Date(), "America/Argentina/San_Juan", "yyyy-MM-dd");
        ord.sincronizadoFinanzas = false;
        appendRow(ss, SHEET_PEDIDOS_3D, ord);
      } else {
        updateRowById(ss, SHEET_PEDIDOS_3D, ord.id, ord);
      }
      return jsonResponse({ ok: true, order: ord });
    }

    if (action === 'updateOrderStatus') {
      updateRowFieldById(ss, SHEET_PEDIDOS_3D, payload.id, 'estado', payload.estado);
      return jsonResponse({ ok: true });
    }

    if (action === 'deleteOrder') {
      deleteRowById(ss, SHEET_PEDIDOS_3D, payload.id);
      return jsonResponse({ ok: true });
    }

    // --------------------------------------------------------
    // C. MÓDULO DE INTEGRACIÓN TALLER -> FINANZAS PERSONALES
    // --------------------------------------------------------
    if (action === 'syncOrderToFinance') {
      var order = payload.order;
      var account = payload.account || 'mercadopago';
      var hoy = Utilities.formatDate(new Date(), "America/Argentina/San_Juan", "yyyy-MM-dd");

      var tx = {
        id: 'tx_tuti_' + Date.now().toString(36),
        type: 'income',
        subtype: 'variable',
        category: CAT_TUTI_INGRESO, // Tuti Regalos 🤓
        account: account,
        fromAccount: '',
        toAccount: '',
        amount: parseFloat(order.total) || 0,
        date: hoy,
        note: 'Venta 3D: ' + (order.productoNombre || 'Pedido') + ' (Cliente: ' + (order.clienteNombre || 'S/N') + ')',
        isHormiga: false,
        goalId: '',
        createdAt: Date.now(),
        currency: 'ARS',
        exchangeRate: ''
      };

      appendRow(ss, SHEET_MOVIMIENTOS, tx);
      updateRowFieldById(ss, SHEET_PEDIDOS_3D, order.id, 'sincronizadoFinanzas', true);

      return jsonResponse({ ok: true, tx: tx });
    }

    if (action === 'syncFilamentExpenseToFinance') {
      var fil = payload.filament;
      var account = payload.account || 'mercadopago';
      var hoy = Utilities.formatDate(new Date(), "America/Argentina/San_Juan", "yyyy-MM-dd");

      var txExpense = {
        id: 'tx_tuti_exp_' + Date.now().toString(36),
        type: 'expense',
        subtype: 'variable',
        category: CAT_TUTI_GASTO, // Tuti Regalos 🤖
        account: account,
        fromAccount: '',
        toAccount: '',
        amount: parseFloat(fil.costoBobina) || 0,
        date: hoy,
        note: 'Compra Filamento: ' + (fil.marca || '') + ' ' + (fil.tipo || '') + ' ' + (fil.color || ''),
        isHormiga: false,
        goalId: '',
        createdAt: Date.now(),
        currency: 'ARS',
        exchangeRate: ''
      };

      appendRow(ss, SHEET_MOVIMIENTOS, txExpense);
      return jsonResponse({ ok: true, tx: txExpense });
    }

    // --------------------------------------------------------
    // D. MÓDULO DE FINANZAS PERSONALES (EXISTENTE)
    // --------------------------------------------------------
    if (action === 'getData') {
      return jsonResponse({
        ok: true,
        email: userEmail,
        transactions: getSheetData(ss, SHEET_MOVIMIENTOS),
        customCategories: getSheetData(ss, SHEET_CATEGORIAS),
        customAccounts: getSheetData(ss, SHEET_CUENTAS),
        goals: getSheetData(ss, SHEET_OBJETIVOS)
      });
    }

    if (action === 'createTx') {
      appendRow(ss, SHEET_MOVIMIENTOS, payload.tx);
      return jsonResponse({ ok: true });
    }

    if (action === 'deleteTx') {
      deleteRowById(ss, SHEET_MOVIMIENTOS, payload.id);
      return jsonResponse({ ok: true });
    }

    if (action === 'createCategory') {
      appendRow(ss, SHEET_CATEGORIAS, payload.cat);
      return jsonResponse({ ok: true });
    }

    if (action === 'deleteCategory') {
      deleteRowById(ss, SHEET_CATEGORIAS, payload.id);
      return jsonResponse({ ok: true });
    }

    if (action === 'createAccount') {
      appendRow(ss, SHEET_CUENTAS, payload.acct);
      return jsonResponse({ ok: true });
    }

    if (action === 'deleteAccount') {
      deleteRowById(ss, SHEET_CUENTAS, payload.id);
      return jsonResponse({ ok: true });
    }

    if (action === 'createGoal') {
      appendRow(ss, SHEET_OBJETIVOS, payload.goal);
      return jsonResponse({ ok: true });
    }

    if (action === 'deleteGoal') {
      deleteRowById(ss, SHEET_OBJETIVOS, payload.id);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: 'Acción desconocida: ' + action });

  } catch (err) {
    return jsonResponse({ ok: false, error: err.toString() });
  }
}

/* ==========================================================
   PROCESADOR DE MENSAJES DE WHATSAPP (TWILIO)
   ========================================================== */
function handleTwilio(rawText) {
  try {
    var texto = String(rawText || '').toLowerCase().trim();
    var ss = getSS();

    var currency = 'ARS';
    if (texto.indexOf('usd') !== -1 || texto.indexOf('dolar') !== -1 || texto.indexOf('dólar') !== -1 || texto.indexOf('us$') !== -1 || texto.indexOf('u$s') !== -1) {
      currency = 'USD';
    }

    var matches = texto.match(/\d+([.,]\d+)?/g);
    var amount = 0;
    if (matches && matches.length > 0) {
      var numStr = matches[0].replace(/\./g, '').replace(',', '.');
      amount = parseFloat(numStr);
    }

    if (!amount || isNaN(amount) || amount <= 0) {
      return twimlResponse("⚠️ No pude detectar el monto.\n\nEjemplos:\n• Gaste 2000 facturas mp\n• Gasto 3500 almuerzo uala\n• Ingreso 40000 freelance naranja");
    }

    var type = 'expense';
    var subtype = 'necesidad';

    if (texto.indexOf('ingreso') !== -1 || texto.indexOf('cobre') !== -1 || texto.indexOf('cobré') !== -1 || texto.indexOf('sueldo') !== -1 || texto.indexOf('venta') !== -1 || texto.indexOf('gane') !== -1 || texto.indexOf('gané') !== -1) {
      type = 'income';
      subtype = (texto.indexOf('sueldo') !== -1 || texto.indexOf('fijo') !== -1) ? 'fijo' : 'variable';
    } else if (texto.indexOf('ahorro') !== -1 || texto.indexOf('inversion') !== -1 || texto.indexOf('inversión') !== -1 || texto.indexOf('plazo fijo') !== -1) {
      type = 'expense';
      subtype = 'ahorro';
    } else if (texto.indexOf('deseo') !== -1 || texto.indexOf('gusto') !== -1 || texto.indexOf('juego') !== -1 || texto.indexOf('salida') !== -1) {
      type = 'expense';
      subtype = 'deseo';
    }

    var account = 'mercadopago';
    var accountLabel = 'Mercado Pago 💳';

    if (texto.indexOf('naranja') !== -1) {
      account = 'naranja';
      accountLabel = 'Naranja X 🍊';
    } else if (texto.indexOf('uala') !== -1 || texto.indexOf('ualá') !== -1) {
      account = 'acct_mt6bnqqy_x8wym5';
      accountLabel = 'Ualá 😎';
    } else if (texto.indexOf('nexo') !== -1) {
      account = 'acct_mt6bol8c_b0ypho';
      accountLabel = 'Nexo ₿';
    } else if (texto.indexOf('dolar') !== -1 || texto.indexOf('colchon') !== -1 || texto.indexOf('colchón') !== -1) {
      account = 'dolar_efectivo';
      accountLabel = 'Dólares Efectivo 💵';
    } else if (texto.indexOf('efectivo') !== -1) {
      account = 'efectivo';
      accountLabel = 'Efectivo ARS 💵';
    } else if (texto.indexOf('banco') !== -1 || texto.indexOf('debito') !== -1 || texto.indexOf('débito') !== -1) {
      account = 'banco';
      accountLabel = 'Banco/Tarjeta 🏦';
    }

    var category = type === 'income' ? 'otro_ing' : 'otro_gasto';
    var catLabel = 'Otro';
    var isHormiga = false;

    if (texto.indexOf('factura de') !== -1 || texto.indexOf('boleta') !== -1 || texto.indexOf('luz') !== -1 || texto.indexOf('gas') !== -1 || texto.indexOf('wifi') !== -1 || texto.indexOf('internet') !== -1 || texto.indexOf('alquiler') !== -1 || texto.indexOf('expensas') !== -1) {
      category = 'servicios';
      catLabel = 'Servicios 💡';
      subtype = 'necesidad';
    } else if (texto.indexOf('factura') !== -1 || texto.indexOf('facturas') !== -1 || texto.indexOf('medialuna') !== -1 || texto.indexOf('medialunas') !== -1 || texto.indexOf('panaderia') !== -1 || texto.indexOf('panadería') !== -1) {
      category = 'restaurantes';
      catLabel = 'Panadería / Merienda 🥐';
      subtype = 'deseo';
      isHormiga = true;
    } else if (texto.indexOf('gym') !== -1 || texto.indexOf('creatina') !== -1 || texto.indexOf('gimnasio') !== -1 || texto.indexOf('proteina') !== -1 || texto.indexOf('proteína') !== -1) {
      category = 'cat_mt6bko5c_xd1wza';
      catLabel = 'Gym 💪';
      subtype = 'necesidad';
    } else if (texto.indexOf('tuti') !== -1) {
      if (type === 'income') {
        category = 'cat_mt6c4eo3_98gokq';
        catLabel = 'Tuti Regalos 🤓';
      } else {
        category = 'cat_mt6c17w5_sbvped';
        catLabel = 'Tuti Regalos 🤖';
      }
    } else if (texto.indexOf('juego') !== -1 || texto.indexOf('steam') !== -1 || texto.indexOf('valorant') !== -1 || texto.indexOf('play') !== -1) {
      category = 'cat_mt6c1scc_d0jkxp';
      catLabel = 'Juegos 🕹️';
      subtype = 'deseo';
    } else if (texto.indexOf('comida') !== -1 || texto.indexOf('super') !== -1 || texto.indexOf('supermercado') !== -1 || texto.indexOf('almuerzo') !== -1 || texto.indexOf('cena') !== -1 || texto.indexOf('carne') !== -1 || texto.indexOf('verduleria') !== -1) {
      category = 'alimentacion';
      catLabel = 'Alimentación 🛒';
      subtype = 'necesidad';
    } else if (texto.indexOf('cafe') !== -1 || texto.indexOf('café') !== -1 || texto.indexOf('kiosco') !== -1 || texto.indexOf('snack') !== -1 || texto.indexOf('alfajor') !== -1 || texto.indexOf('golosina') !== -1 || texto.indexOf('helado') !== -1) {
      category = 'restaurantes';
      catLabel = 'Snacks / Kiosco 🍽️';
      subtype = 'deseo';
      isHormiga = true;
    } else if (texto.indexOf('transporte') !== -1 || texto.indexOf('uber') !== -1 || texto.indexOf('remis') !== -1 || texto.indexOf('sube') !== -1 || texto.indexOf('nafta') !== -1 || texto.indexOf('combustible') !== -1) {
      category = 'transporte';
      catLabel = 'Transporte 🚗';
      subtype = 'necesidad';
    } else if (texto.indexOf('netflix') !== -1 || texto.indexOf('spotify') !== -1 || texto.indexOf('youtube') !== -1 || texto.indexOf('icloud') !== -1) {
      category = 'suscripciones';
      catLabel = 'Suscripciones 📺';
      subtype = 'deseo';
    }

    if (texto.indexOf('hormiga') !== -1 || texto.indexOf('🐜') !== -1) {
      isHormiga = true;
    }

    var hoy = Utilities.formatDate(new Date(), "America/Argentina/San_Juan", "yyyy-MM-dd");

    var newTx = {
      id: 'tx_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      type: type,
      subtype: subtype,
      category: category,
      account: account,
      fromAccount: '',
      toAccount: '',
      amount: amount,
      date: hoy,
      note: rawText,
      isHormiga: isHormiga,
      goalId: '',
      createdAt: Date.now(),
      currency: currency,
      exchangeRate: ''
    };

    appendRow(ss, SHEET_MOVIMIENTOS, newTx);

    var simbolo = currency === 'USD' ? 'US$' : '$';
    var tipoDesc = type === 'income' ? '🟢 Ingreso' : '🔴 Gasto';
    var respuesta = '✅ ' + tipoDesc + ' de ' + simbolo + ' ' + amount.toLocaleString('es-AR') + ' registrado.' +
                    '\n📁 Categoría: ' + catLabel +
                    '\n💳 Cuenta: ' + accountLabel +
                    (isHormiga ? '\n🐜 Marcado como Gasto Hormiga' : '');

    return twimlResponse(respuesta);
  } catch (err) {
    return twimlResponse('❌ Error al procesar: ' + err.toString());
  }
}

/* ==========================================================
   INICIALIZACIÓN DE HOJAS Y ENCABEZADOS
   ========================================================== */
function ensureSheets() {
  var ss = getSS();

  var schemas = [
    // Finanzas
    { name: SHEET_MOVIMIENTOS, headers: ['id','type','subtype','category','account','fromAccount','toAccount','amount','date','note','isHormiga','goalId','createdAt','currency','exchangeRate'] },
    { name: SHEET_CATEGORIAS,  headers: ['id','label','emoji','type','subtype'] },
    { name: SHEET_CUENTAS,     headers: ['id','label','emoji'] },
    { name: SHEET_OBJETIVOS,   headers: ['id','name','emoji','targetAmount','deadline','createdAt'] },
    // Tuti Regalos 3D
    { name: SHEET_PRODUCTOS_3D,  headers: ['id','nombre','categoria','precioVenta','costoEstimado','pesoGramos','tiempoMinutos','colorSugerido','imagenUrl','descripcion','publicadoTienda','stock','destacado','personalizable','createdAt'] },
    { name: SHEET_FILAMENTOS_3D, headers: ['id','marca','tipo','color','pesoTotalGramos','pesoRestanteGramos','costoBobina','costoPorGramo','temperatura','estado','createdAt'] },
    { name: SHEET_PEDIDOS_3D,    headers: ['id','clienteNombre','clienteTelefono','productoId','productoNombre','color','textoPersonalizado','cantidad','total','costoTotal','estado','metodoPago','sincronizadoFinanzas','fecha','createdAt'] }
  ];

  schemas.forEach(function(schema) {
    var sheet = ss.getSheetByName(schema.name);
    if (!sheet) {
      sheet = ss.insertSheet(schema.name);
      sheet.appendRow(schema.headers);
    } else if (sheet.getLastRow() === 0) {
      sheet.appendRow(schema.headers);
    }
  });

  // Asegurar productos semilla iniciales si la hoja de productos está vacía
  var prodSheet = ss.getSheetByName(SHEET_PRODUCTOS_3D);
  if (prodSheet && prodSheet.getLastRow() === 1) {
    var seedProducts = [
      ['prod_1', 'Lámpara Lunar Personalizada 3D', 'Lámparas & Deco', 18500, 3200, 140, 360, 'Blanco Luna', 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=80', 'Lámpara lunar con textura topográfica real y base de madera opcional. Admite grabado con foto o texto.', true, 8, true, true, Date.now()],
      ['prod_2', 'Soporte Gamer de Mando / Auriculares', 'Gamer & Setup', 14200, 2400, 110, 280, 'Negro Mate', 'https://images.unsplash.com/photo-1612287233215-09d57a2f1906?w=600&auto=format&fit=crop&q=80', 'Soporte ergonómico compatible con mandos de PS5, Xbox y Switch. Estabilidad con base antideslizante.', true, 12, true, false, Date.now()],
      ['prod_3', 'Llavero Spotify Code + Foto Grabada', 'Regalos & Parejas', 5500, 650, 25, 45, 'Negro y Blanco', 'https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?w=600&auto=format&fit=crop&q=80', 'Llavero con el código escaneable de tu canción favorita de Spotify y nombres personalizados.', true, 25, true, true, Date.now()],
      ['prod_4', 'Maceta Geométrica Facetada', 'Hogar & Plantas', 9800, 1800, 85, 180, 'Mármol Nórdico', 'https://images.unsplash.com/photo-1485955900006-10f4d324d411?w=600&auto=format&fit=crop&q=80', 'Maceta de diseño poligonal para suculentas y cactus con orificio de drenaje inteligente.', true, 15, false, false, Date.now()]
    ];
    seedProducts.forEach(function(row) { prodSheet.appendRow(row); });
  }

  // Asegurar filamentos semilla si está vacía
  var filSheet = ss.getSheetByName(SHEET_FILAMENTOS_3D);
  if (filSheet && filSheet.getLastRow() === 1) {
    var seedFilaments = [
      ['fil_1', 'Grilon3', 'PLA', 'Negro Mate', 1000, 850, 19500, 19.5, '205°C', 'Activo', Date.now()],
      ['fil_2', 'PrintaLot', 'PLA Silk', 'Oro Seda', 1000, 620, 24000, 24.0, '210°C', 'Activo', Date.now()],
      ['fil_3', 'Grilon3', 'PLA', 'Blanco Luna', 1000, 780, 19500, 19.5, '205°C', 'Activo', Date.now()],
      ['fil_4', 'PrintaLot', 'PLA', 'Mármol Nórdico', 1000, 450, 23000, 23.0, '210°C', 'Activo', Date.now()]
    ];
    seedFilaments.forEach(function(row) { filSheet.appendRow(row); });
  }
}

/* ==========================================================
   HELPERS BASE DE DATOS
   ========================================================== */
function getSheetData(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];
  var rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];

  var headers = rows[0];
  var result = [];
  for (var i = 1; i < rows.length; i++) {
    var row = rows[i];
    if (!row[0]) continue;
    var item = {};
    headers.forEach(function(h, idx) {
      var val = row[idx];
      if (h === 'date' && val instanceof Date) {
        val = Utilities.formatDate(val, "America/Argentina/San_Juan", "yyyy-MM-dd");
      }
      item[h] = val;
    });
    result.push(item);
  }
  return result;
}

function appendRow(ss, sheetName, item) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return;
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var newRow = headers.map(function(h) {
    return item[h] !== undefined ? item[h] : '';
  });
  sheet.appendRow(newRow);
}

function updateRowById(ss, sheetName, id, updatedItem) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return;
  var rows = sheet.getDataRange().getValues();
  var headers = rows[0];
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      var rowNum = i + 1;
      headers.forEach(function(h, idx) {
        if (updatedItem[h] !== undefined) {
          sheet.getRange(rowNum, idx + 1).setValue(updatedItem[h]);
        }
      });
      break;
    }
  }
}

function updateRowFieldById(ss, sheetName, id, fieldName, value) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return;
  var rows = sheet.getDataRange().getValues();
  var headers = rows[0];
  var colIdx = headers.indexOf(fieldName);
  if (colIdx === -1) return;

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sheet.getRange(i + 1, colIdx + 1).setValue(value);
      break;
    }
  }
}

function deleteRowById(ss, sheetName, id) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return;
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sheet.deleteRow(i + 1);
      break;
    }
  }
}

function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function twimlResponse(msg) {
  var safeMsg = msg.replace(/[<>&'"]/g, function (c) {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case '\'': return '&apos;';
      case '"': return '&quot;';
    }
  });

  var xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
            '<Response>\n' +
            '  <Message>' + safeMsg + '</Message>\n' +
            '</Response>';

  return ContentService.createTextOutput(xml).setMimeType(ContentService.MimeType.XML);
}
