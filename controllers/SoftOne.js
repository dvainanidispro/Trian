'use strict';




///////////////////////////////////          DEPENDENCIES          ////////////////////////////////////
// require('dotenv').config();
const axios                     = require('axios');
let { uniqueOf, treeOf }        = require('./utilities.js');
const { setTimeout: delay }     = require('node:timers/promises');





///////////////////////////////////            VARIABLES           /////////////////////////////////////


let clientID = process.env.CLIENTID;
let appId = (process.env.APPID).toString();

const planoIdentifier = 'PLANO';


/** The object that holds the fetch functions from SoftOne */
let SoftOne = {};


/** The object that holds all stored data. Only for System or Administrator use */
let Data = {
    customers: [],
    lens: [],
    frames: [],
    customerEmails: [],
    colors: [],
    services: [],
};


/** The object that holds the publicly available data (for not-signed guests) */
let PublicData = {
    lens: [],
    lensTokai: [],
    lensTrian: [],
    lensTrianPlano: [],
    frames: [],
    uniqueOfLens: {},
    uniqueOfLensTokai: {},
    uniqueOfLensTrian: {},
    uniqueOfLensTrianPlano: {},
    uniqueOfFrames: {},
    treeOfLensTrian: {},
    treeOfLensTokai: {},
    treeOfLensTrianAlt: {},
    treeOfLensTokaiAlt: {},
    colors: [],
    services: [],
};


/** The object that holds the data that is available for authorized customers */
let DataForCustomers = {
    lens: [],
    lensTokai: [],
    lensTrian: [],
    lensTrianPlano: [],
    frames: [],
};
// Μελλοντικά, θα αποθηκεύονται ανά τιμολογιακή κατηγορία πελάτη πχ frames['Κατ1'], frames['Κατ2'] κλπ





/////////////////////////////////////////////////////////////////////////////////////////////////////////
/////////////////////////////////         GET DATA FROM SOFTONE        //////////////////////////////////



/** Λήψη δεδομένων για την ανανέωση και τις διαδρομές /show. */
SoftOne.fetch = async (sqlName, pagination=false) => {
    const response = await axios.get(process.env.SOFTONEURL, {
        data: {
            service: "SqlData",
            clientID,
            appId,
            SqlName: sqlName,
            page: pagination ? 1 : 0,
            rowofpage: pagination ? 100 : 9999999,
        },
        responseType: 'arraybuffer',
        timeout: 90000,
        validateStatus: () => true,   // Το SoftOne μπορεί να επιστρέψει JSON σφάλματος και σε αποτυχία HTTP.
    });

    // Μετατρέπουμε τα αλαμπουρνέζικα σε unicode
    // Το SoftOne το 2026 δίνει: Content-Type: application/json; charset=windows-1253  -  Αν μελλοντικά δώσει UTF-8, θα το ανιχνεύουμε αυτόματα.
    const encoding = /charset=utf-8/i.test(response.headers['content-type']) ? 'utf-8' : 'windows-1253';
    const decoded = new TextDecoder(encoding).decode(response.data);
    let result;
    try {
        result = JSON.parse(decoded);
    } catch {
        throw new Error(`HTTP ${response.status} — Η απάντηση του SoftOne δεν είναι έγκυρο JSON.`);
    }

    if (response.status < 200 || response.status >= 300 || result?.success !== true || !Array.isArray(result.rows)) {
        // Καταγράφουμε την απάντηση σφάλματος χωρίς εγγραφές πελατών ή προϊόντων.
        const details = Array.isArray(result) ? { rows: result.length }
            : Array.isArray(result?.rows) ? { ...result, rows: result.rows.length } : result;
        throw new Error(`HTTP ${response.status} — ${JSON.stringify(details)}`);
    }
    return result;
};


/** Οι πελάτες είναι πάντα η πρώτη κλήση και λειτουργούν ως έλεγχος επικοινωνίας. */
SoftOne.refresh = async function() {
    const collections = [
        // [Όνομα ερωτήματος SoftOne, ονομασία για τα logs, συνάρτηση επεξεργασίας, επιτρέπεται κενή λίστα]
        ['CustomerData', 'πελάτες', prepareCustomers, false],
        ['ItemsData1', 'σκελετοί', prepareFrames, false],
        ['ItemsData2', 'φακοί', prepareLens, false],
        ['ColorsInfo', 'χρώματα', prepareColors, true],
        ['ServicesData', 'υπηρεσίες', prepareServices, true],
    ];
    const next = { data: {}, publicData: {}, dataForCustomers: {} };

    for (const [sqlName, label, prepare, allowEmpty] of collections) {
        await delay(1000);
        try {
            const { rows } = await SoftOne.fetch(sqlName);
            if ((!allowEmpty && !rows.length) || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
                throw new Error("Κενή ή μη έγκυρη λίστα εγγραφών.");
            }
            console.log(`Ήρθαν ${rows.length} ${label}`);
            prepare(rows, next);
        } catch (error) {
            const reason = axios.isAxiosError(error) && !error.response
                ? `Το SoftOne δεν απάντησε. ${error.message}`
                : error.message;
            throw new Error(`${sqlName} (${label}) — ${reason}`);
        }
    }

    // Τα routes κρατούν αναφορές στα τρία αντικείμενα. Τα ενημερώνουμε μαζί, χωρίς ενδιάμεσο await.
    Object.assign(Data, next.data);
    Object.assign(PublicData, next.publicData);
    Object.assign(DataForCustomers, next.dataForCustomers);
};



function prepareCustomers(customers, { data }) {
    data.customers = customers;
    data.customerEmails = customers.map(customer => customer.email).filter(email => email?.includes("@"));
}

function prepareFrames(frames, { data, publicData, dataForCustomers }) {
    data.frames = frames;
    publicData.frames = frames.map(frame => {
        return {
            "Κωδικός": frame['Κωδικός'],
            "Περιγραφή": frame['Περιγραφή'],
            "Κατασκευαστής": frame['Κατασκευαστής'],
            "Μάρκα": frame['Μάρκα'],
            "Χρώμα": frame['Χρώμα'],
            "Μοντέλο": frame['Μοντέλο'],
            "Παράδοση": frame['Παράδοση'],
        }
    });
    dataForCustomers.frames = frames.map(frame => {
        return {
            "Κωδικός": frame['Κωδικός'],
            "Περιγραφή": frame['Περιγραφή'],
            "Κατασκευαστής": frame['Κατασκευαστής'],
            "Μάρκα": frame['Μάρκα'],
            "Χρώμα": frame['Χρώμα'],
            "Μοντέλο": frame['Μοντέλο'],
            "Παράδοση": frame['Παράδοση'],
            "Τιμή": frame['Χονδρικής'],
            "Υπόλοιπο": frame['Υπόλοιπο'],
        }
    });

    publicData.uniqueOfFrames = uniqueOf(publicData.frames,["Κατασκευαστής","Μάρκα","Χρώμα","Μοντέλο"]);
}

function prepareLens(lens, { data, publicData, dataForCustomers }) {
    data.lens = lens;
    publicData.lens = lens.map(len => {
        return {
            "Κωδικός": len['Κωδικός'],
            "Περιγραφή": len['Περιγραφή'],
            "Κατασκευαστής": len['Κατασκευαστής'],
            "Σφαίρωμα": len['Σφαίρωμα'],
            "Κύλινδρος": len['Κύλινδρος'],
            "Σφαίρωμα2": len['Σφαίρωμα2'],
            "Κύλινδρος2": len['Κύλινδρος2'],
            "Διάθλ": len['ΔείκτηςΔιάθλ'],
            "Επίστρωση": len['Επίστρωση'],
            "Υλικό": len['Υλικό'],
            "Διάμετρος": len['Διάμετρος'],
            "Παράδοση": len['Παράδοση'],
            "ΤιμΚατ": len['ΤιμολογιακήΚατηγορία'],
            "Χρώμα": len['Χρώμα'],
            "ΒάσηΚαμπυλότητας": len['ΒάσηΚαμπυλότητας'] ?? '',       // Δεν υπάρχει πάντα.
        };
    });
    dataForCustomers.lens = lens.map(len => {
        return {
            "Κωδικός": len['Κωδικός'],
            "Περιγραφή": len['Περιγραφή'],
            "Κατασκευαστής": len['Κατασκευαστής'],
            "Σφαίρωμα": len['Σφαίρωμα'],
            "Κύλινδρος": len['Κύλινδρος'],
            "Σφαίρωμα2": len['Σφαίρωμα2'],
            "Κύλινδρος2": len['Κύλινδρος2'],
            "Διάθλ": len['ΔείκτηςΔιάθλ'],
            "Επίστρωση": len['Επίστρωση'],
            "Υλικό": len['Υλικό'],
            "Διάμετρος": len['Διάμετρος'],
            "Παράδοση": len['Παράδοση'],
            "ΤιμΚατ": len['ΤιμολογιακήΚατηγορία'],
            "Χρώμα": len['Χρώμα'],
            "ΒάσηΚαμπυλότητας": len['ΒάσηΚαμπυλότητας'] ?? '',      // Δεν υπάρχει πάντα.
            "Τιμή": len['Χονδρικής'],
            "Υπόλοιπο": len['Υπόλοιπο'],
        };
    });

    publicData.lensTokai = publicData.lens.filter(lens => lens['Κατασκευαστής']=="TOKAI");
    publicData.lensTrian = publicData.lens.filter(lens => lens['Κατασκευαστής']=="TRIAN" && lens['Σφαίρωμα']!==planoIdentifier);
    publicData.lensTrianPlano = publicData.lens.filter(lens => lens['Κατασκευαστής']=="TRIAN" && lens['Σφαίρωμα']===planoIdentifier);
    dataForCustomers.lensTokai = dataForCustomers.lens.filter(lens => lens['Κατασκευαστής']=="TOKAI");
    dataForCustomers.lensTrian = dataForCustomers.lens.filter(lens => lens['Κατασκευαστής']=="TRIAN" && lens['Σφαίρωμα']!==planoIdentifier);
    dataForCustomers.lensTrianPlano = dataForCustomers.lens.filter(lens => lens['Κατασκευαστής']=="TRIAN" && lens['Σφαίρωμα']===planoIdentifier);

    let lensAttributes = ['Κατασκευαστής','Σφαίρωμα','Κύλινδρος','Διάθλ','Επίστρωση','Υλικό','Διάμετρος'];
    publicData.uniqueOfLens = uniqueOf(publicData.lens,lensAttributes);

    lensAttributes = lensAttributes.filter(attribute => attribute!='Κατασκευαστής');
    publicData.uniqueOfLensTokai = uniqueOf(publicData.lensTokai,lensAttributes);
    publicData.uniqueOfLensTrian = uniqueOf(publicData.lensTrian,lensAttributes);
    publicData.uniqueOfLensTrianPlano = uniqueOf(publicData.lensTrianPlano,lensAttributes);

    console.log([
        `Φακοί Trian: ${Object.keys(publicData.lensTrian).length}`,
        `Φακοί Trian Plano: ${Object.keys(publicData.lensTrianPlano).length}`,
        `Φακοί Tokai: ${Object.keys(publicData.lensTokai).length}`
    ].join(', '));

    publicData.treeOfLensTrian = treeOf(publicData.lensTrian,["Σφαίρωμα","Κύλινδρος"]);
    publicData.treeOfLensTokai = treeOf(publicData.lensTokai,["Σφαίρωμα","Κύλινδρος"]);
    publicData.treeOfLensTrianAlt = treeOf(publicData.lensTrian,["Σφαίρωμα2","Κύλινδρος2"]);
    publicData.treeOfLensTokaiAlt = treeOf(publicData.lensTokai,["Σφαίρωμα2","Κύλινδρος2"]);
    console.log("Επιτυχής δημιουργία trees");
}

function prepareColors(rows, { data, publicData }) {
    const colors = rows.map(color => {
        const darknessIds = color['Σκουρότητες']?.trim()
            ? color['Σκουρότητες'].split(',').map(id => id.trim())
            : [];
        const darknesses = color['Σκουρότητες info'] ? JSON.parse(color['Σκουρότητες info']) : [];

        return {
            "id": color['Χρώμα'],
            "name": color['Χρώμα Ονομασία'],
            "darknesses": darknesses.map((darkness, index) => ({
                "id": darknessIds[index],
                "code": darkness['Σκουρότητα'],
                "name": darkness['Σκουρότητα Ονομασία'],
            })),
        };
    });

    data.colors = colors;
    publicData.colors = colors;
}

function prepareServices(services, { data, publicData }) {
    data.services = services;
    publicData.services = services;
}



///////////////////////////////////     GET CUSTOMER BY EMAIL       /////////////////////////////////////

/** Returns a customer object (or null), given their email */
let getCustomer = (email) => {
    let store = null;

    // 1. Ψάξε για υποκατάστημα με αυτό το email. 
    // Είναι υποκατάστημα αν έχει διαφορετικό email από το email του κύριου καταστήματος
    let brunch = Data.customers.find( customer => customer['Email Υπ/τος']==email && customer['email']!=customer['Email Υπ/τος'] ) ?? null; 
    if (brunch) {
        brunch['email']=brunch['Email Υπ/τος'];
        brunch['Πόλη']=brunch['Πόλη Υπ/τος'];
        brunch['Διεύθυνση']=brunch['Διεύθυνση Υπ/τος'];
        brunch['ΤΚ']=brunch['ΤΚ Υπ/τος'];
        brunch['Τηλέφωνο']=brunch['Τηλέφωνο Υπ/τος'];
        store = brunch;
    }

    // 2. Ψάξε για κύριο κατάστημα με αυτό το email, αν δεν βρέθηκε υποκατάστημα
    store = store ?? Data.customers.find( customer=>customer['email']==email ) ?? null;
    if (!store) {return null}

    // 3. Είτε κατάστημα, είτε υποκατάστημα, συνεχίζουμε:
    store['Τρ.Αποστολής'] = (store['Τρ.Αποστολής']!="0") ? store['Τρ.Αποστολής'] : store['Τρόπος αποστολής Υπ/τος'];
    store.deliveryCost = (['ACS','SPEEDEX'].some(d=>store['Τρ.Αποστολής']?.includes(d))) ? 2.6 : 0;
    store.vat = (store['Λογ.Κατηγορία'].includes('Κανονικό Φ.Π.Α.')) ? 0.24 
        : (store['Λογ.Κατηγορία'].includes('Μειωμένο Φ.Π.Α.')) ? 0.17 : 0;
    // Διάγραψε όλα τα keys που περιέχουν 'Υπ/τος', διότι είναι άχρηστα.
    let keys = Object.keys(store);
    keys.forEach(key => {
        if ( key.includes('Υπ/τος') ) { delete store[key] }
    });
    return store;

};






///////////////////////////////////         EXPORTS         /////////////////////////////////////

module.exports = {SoftOne, Data, PublicData, DataForCustomers, getCustomer};
