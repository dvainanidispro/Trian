'use strict';


console.log('Initializing API server...');
console.log('Node.js version: ' + process.version);


///////////////////////////////////         DEPENDENCIES         /////////////////////////////////////

// load env variables. Call this just once (not in every file) but before the dependencies!
require('dotenv').config();     
// Set up Express server
const express = require('express');
const server = express();
var cors = require('cors');
const Security = require('./controllers/security.js');

server.use(Security);

// Status monitor
// let statusMonitor = require('./controllers/status.js');
// server.use(statusMonitor.middleware);

// grab post/put variables, json objects and send static files
server.use(express.urlencoded({extended: false})); 
server.use(express.json());
// server.use(express.static('public')); 

// Database
const {db, dbTest} = require('./models/database.js');

// Order Queue (retry παραγγελιών προς SoftOne), δηλώνει το setInterval
require('./controllers/orderQueue.js');






///////////////////////////////         VARIABLES & FUNCTIONS         ////////////////////////////////

// SoftOneData
let {SoftOne, Data, getCustomer} = require('./controllers/SoftOne.js');
const {sendErrorLoadingEmail} = require('./controllers/notifications.js');

// Middleware
let {validateSystemToken, validate} = require('./controllers/validate.js');

// Firebase
const {validateFirebaseToken} = require('./controllers/firebase.js');

// Other variables
let environment = process.env.ENVIRONMENT;
let refreshIntervalInHours = process.env.REFRESHINTERVAL??24;   // in hours
/** When this is true, an update is being performed, so no other update can be done simultaneously */
let updatingNow = false;    // to prevent multiple simultaneous updates from SoftOne
/** When this gets true, the service is ready for use */
let dataOK = false;

////////////////////////          INITIALIZE SOFTONE DATA COLLECTION            //////////////////////////



/** Κοινή διαδικασία για εκκίνηση, περιοδική και χειροκίνητη ανανέωση. */
let fetchEverythingFromSoftOne = async function(once=false) {
    if (updatingNow) {return} 
    updatingNow = true;    // prevent multiple simultaneous updates from SoftOne
    try {
        console.log("Έναρξη λήψης πελατών και προϊόντων από το SoftOne");
        await SoftOne.refresh();
        dataOK = true;
        console.log(`\x1b[32m Η υπηρεσία είναι έτοιμη! \x1b[0m`);
    } catch (error) {
        console.error("Η ενημέρωση από το SoftOne απέτυχε: ", error.message);
        if (dataOK) {
            console.log("Διατηρούνται τα δεδομένα της προηγούμενης επιτυχούς ενημέρωσης.");
        } else {
            console.error(`\x1b[31m Η υπηρεσία δεν είναι έτοιμη. Αποτυχία ενημέρωσης! \x1b[0m`);
        }
        sendErrorLoadingEmail();
    } finally {
        updatingNow = false;
    }

    if (!once) {
        setInterval(() => fetchEverythingFromSoftOne(true), 1000*60*60*refreshIntervalInHours);
    }
}
dbTest(db).then(_=>{
    fetchEverythingFromSoftOne();
});















/////////////////////////////////////////////////////////////////////////////////////////////////////////
//////////////////////////////////////        WEB ROUTES         ////////////////////////////////////////


server.get('/',(req,res)=>{
    res.send(`
    <img src="/trian.png">
    `);
});

server.get('/trian.png', cors(), (req,res) => {
    res.sendFile(__dirname+'/public/trian.png');
});

server.get('/favicon.ico', cors(), (req,res) => {
    res.sendFile(__dirname+'/public/favicon.ico');
});


// healthcheck for deployment. When this returns 200, the service is ready, and the traffic is switched to this deployment
server.get('/health', (req,res) => {
    if (!dataOK) { 
        res.status(503).send('Η υπηρεσία βρίσκεται σε στάδιο εκκίνισης. Παρακαλώ περιμένετε.'); 
        return;
    }
    res.send('Η υπηρεσία είναι έτοιμη για χρήση');
}); 



//////////////////////////////////////        PROFILE         ////////////////////////////////////////

server.get(['/api/profile','/profile'], validateFirebaseToken, (req,res) => {
    res.json(req.customer);
});



////////////////////////////////      API ROUTES FOR TESTING      ///////////////////////////////////

const testRouter = require('./routes/test.js');
server.use('/api/test', testRouter);


////////////////////////////////        REALTIME "SHOW" ROUTES         //////////////////////////////////

const showRouter = require('./routes/show.js');
server.use('/show', showRouter);


////////////////////////////////             FILTER ROUTES             //////////////////////////////////

const filterRouter = require('./routes/filter.js');
server.use('/api/filter', filterRouter);


////////////////////////////////            LENS TREE ROUTES           //////////////////////////////////

const treeRouter = require('./routes/tree.js');
server.use('/api/tree', treeRouter);


////////////////////////////////              ORDER ROUTES            //////////////////////////////////

const orderRouter = require('./routes/order.js');
server.use('/api/order', orderRouter);


/////////////////////////////////            VALIDATE ROUTES          //////////////////////////////////

server.post('/api/validate/cart', validateFirebaseToken, (req,res) => {
    res.json(validate.cart(req.body,req.customer));
});



//////////////////////////      PROTECTED API ROUTES FOR SYSTEM AND FIREBASE      //////////////////

server.get('/api/all/:token/customers', validateSystemToken, async (req,res) => {
    res.json(Data.customers);
});

server.get('/api/all/:token/frames', validateSystemToken, async (req,res) => {
    res.json(Data.frames);
});

server.get('/api/all/:token/lens', validateSystemToken, async (req,res) => {
    res.json(Data.lens);
});


server.get('/api/validatecustomer/:token/:email', validateSystemToken, (req,res) => {         
    res.json( getCustomer(req.params.email) );
});

server.get('/api/update/:token', validateSystemToken, (req,res) => {
    if (updatingNow) {
        res.send('Μια ενημέρωση πελατών και προϊόντων βρίσκεται ήδη σε εξέλιξη. Παρακαλώ περιμένετε.');
        return;
    }
    console.log('Ζητήθηκε χειροκίνητα ανανέωση πελατών και προϊόντων');
    // fetch everything from SoftOne and update Data
    fetchEverythingFromSoftOne(true);   // once=true, δηλαδή MHN βάλεις setInterval
    res.send('Λήφθηκε εντολή για ενημέρωση πελατών και προϊόντων. Η ενημέρωση θα ολοκληρωθεί στα επόμενα λεπτά.');
});

// server.get('/status/:token', validateSystemToken, statusMonitor.pageRoute);




/////////////////////////////////////////////////////////////////////////////////////////////////////////
/////////////////////////////////          START THE SERVER         /////////////////////////////////////


let port = process.env.PORT??80;
let listeningURL = process.env.RAILWAY_PUBLIC_DOMAIN ?? process.env.LISTENINGURL ?? 'http://localhost';
const startWebServer = (server,port,listeningURL) => {
    server.listen(port, () => {
        let presentTime = () => (new Date()).toLocaleString('el-GR',{hourCycle: 'h23', dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Athens'});
        console.log(`\x1b[35m Server is listening at \x1b[4m ${listeningURL} \x1b[0m\x1b[35m. Started at: ${presentTime()}. \x1b[0m`);
    });
};
startWebServer(server,port,listeningURL);
