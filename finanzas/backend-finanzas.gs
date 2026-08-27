/* ==========================================================
   LEDGER BACKEND - GOOGLE APPS SCRIPT (Multi-Moneda ARS/USD)
   Soporta Frontend Web + Webhook Twilio WhatsApp
   ========================================================== */

var SPREADSHEET_ID = '14zUGo4gRvKRSnZVvDErjB29SX7agH0NrrRWsLGimm_Y';
var CLIENT_ID = '114555348675-l9pab7nv25nn1ios3ua0uas2n1qeae94.apps.googleusercontent.com';
var AUTORIZADOS = ['valentinmoralesguarro@gmail.com'];

var SHEET_MOVIMIENTOS = 'Movimientos';
var SHEET_CATEGORIAS  = 'Categorias';
var SHEET_CUENTAS     = 'Cuentas';
var SHEET_OBJETIVOS   = 'Objetivos';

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
    return ContentService.createTextOutput('Ledger Multi-Currency Backend Online');
  } catch (err) {
    return ContentService.createTextOutput('Error: ' + err.message);
  }
}

/* ==========================================================
   ROUTER: doPost (Twilio WhatsApp + Frontend Web)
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
          twilioBody = decodeURIComponent(match.replace(/\+/g, ' '));
        }
      }
    }

    if (twilioBody) {
      return handleTwilio(twilioBody);
    }

    // 2. Peticiones de la Web App (JSON)
    var payload = {};
    if (e && e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    }

    var action = payload.action;
    var ss = getSS();
    var userEmail = AUTORIZADOS[0];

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

    // 1. Extraer Divisa (ARS o USD)
    var currency = 'ARS';
    if (texto.indexOf('usd') !== -1 || texto.indexOf('dolar') !== -1 || texto.indexOf('dólar') !== -1 || texto.indexOf('us$') !== -1 || texto.indexOf('u$s') !== -1) {
      currency = 'USD';
    }

    // 2. Extraer Monto numérico
    var matches = texto.match(/\d+([.,]\d+)?/g);
    var amount = 0;
    if (matches && matches.length > 0) {
      var numStr = matches[0].replace(/\./g, '').replace(',', '.');
      amount = parseFloat(numStr);
    }

    if (!amount || isNaN(amount) || amount <= 0) {
      return twimlResponse("⚠️ No pude detectar el monto.\n\nEjemplos:\n• Gaste 2000 facturas mp\n• Gasto 3500 almuerzo uala\n• Ingreso 40000 freelance naranja");
    }

    // 3. Determinar Tipo y Subtipo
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

    // 4. Determinar Cuenta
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

    // 5. Determinar Categoría y Detección de Gastos
    var category = type === 'income' ? 'otro_ing' : 'otro_gasto';
    var catLabel = 'Otro';
    var isHormiga = false;

    // A. Servicios (Luz, gas, wifi, boletas) -> Gasto Fijo / Necesidad
    if (texto.indexOf('factura de') !== -1 || texto.indexOf('boleta') !== -1 || texto.indexOf('luz') !== -1 || texto.indexOf('gas') !== -1 || texto.indexOf('wifi') !== -1 || texto.indexOf('internet') !== -1 || texto.indexOf('alquiler') !== -1 || texto.indexOf('expensas') !== -1) {
      category = 'servicios';
      catLabel = 'Servicios 💡';
      subtype = 'necesidad';
    }
    // B. Panadería / Facturas / Medialunas -> Deseo / Hormiga
    else if (texto.indexOf('factura') !== -1 || texto.indexOf('facturas') !== -1 || texto.indexOf('medialuna') !== -1 || texto.indexOf('medialunas') !== -1 || texto.indexOf('panaderia') !== -1 || texto.indexOf('panadería') !== -1) {
      category = 'restaurantes';
      catLabel = 'Panadería / Merienda 🥐';
      subtype = 'deseo';
      isHormiga = true;
    }
    // C. Gym y Suplementos
    else if (texto.indexOf('gym') !== -1 || texto.indexOf('creatina') !== -1 || texto.indexOf('gimnasio') !== -1 || texto.indexOf('proteina') !== -1 || texto.indexOf('proteína') !== -1) {
      category = 'cat_mt6bko5c_xd1wza';
      catLabel = 'Gym 💪';
      subtype = 'necesidad';
    }
    // D. Tuti Regalos
    else if (texto.indexOf('tuti') !== -1) {
      if (type === 'income') {
        category = 'cat_mt6c4eo3_98gokq';
        catLabel = 'Tuti Regalos 🤓';
      } else {
        category = 'cat_mt6c17w5_sbvped';
        catLabel = 'Tuti Regalos 🤖';
      }
    }
    // E. Juegos y entretenimiento digital
    else if (texto.indexOf('juego') !== -1 || texto.indexOf('steam') !== -1 || texto.indexOf('valorant') !== -1 || texto.indexOf('play') !== -1) {
      category = 'cat_mt6c1scc_d0jkxp';
      catLabel = 'Juegos 🕹️';
      subtype = 'deseo';
    }
    // F. Alimentación General
    else if (texto.indexOf('comida') !== -1 || texto.indexOf('super') !== -1 || texto.indexOf('supermercado') !== -1 || texto.indexOf('almuerzo') !== -1 || texto.indexOf('cena') !== -1 || texto.indexOf('carne') !== -1 || texto.indexOf('verduleria') !== -1) {
      category = 'alimentacion';
      catLabel = 'Alimentación 🛒';
      subtype = 'necesidad';
    }
    // G. Snacks / Cafés / Kiosco
    else if (texto.indexOf('cafe') !== -1 || texto.indexOf('café') !== -1 || texto.indexOf('kiosco') !== -1 || texto.indexOf('snack') !== -1 || texto.indexOf('alfajor') !== -1 || texto.indexOf('golosina') !== -1 || texto.indexOf('helado') !== -1) {
      category = 'restaurantes';
      catLabel = 'Snacks / Kiosco 🍽️';
      subtype = 'deseo';
      isHormiga = true;
    }
    // H. Transporte
    else if (texto.indexOf('transporte') !== -1 || texto.indexOf('uber') !== -1 || texto.indexOf('remis') !== -1 || texto.indexOf('sube') !== -1 || texto.indexOf('nafta') !== -1 || texto.indexOf('combustible') !== -1) {
      category = 'transporte';
      catLabel = 'Transporte 🚗';
      subtype = 'necesidad';
    }
    // I. Suscripciones
    else if (texto.indexOf('netflix') !== -1 || texto.indexOf('spotify') !== -1 || texto.indexOf('youtube') !== -1 || texto.indexOf('icloud') !== -1) {
      category = 'suscripciones';
      catLabel = 'Suscripciones 📺';
      subtype = 'deseo';
    }

    // 6. Forzar gasto hormiga si incluye "hormiga" o 🐜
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
    { name: SHEET_MOVIMIENTOS, headers: ['id','type','subtype','category','account','fromAccount','toAccount','amount','date','note','isHormiga','goalId','createdAt','currency','exchangeRate'] },
    { name: SHEET_CATEGORIAS,  headers: ['id','label','emoji','type','subtype'] },
    { name: SHEET_CUENTAS,     headers: ['id','label','emoji'] },
    { name: SHEET_OBJETIVOS,   headers: ['id','name','emoji','targetAmount','deadline','createdAt'] }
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
