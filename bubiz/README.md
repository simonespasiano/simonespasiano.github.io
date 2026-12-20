# Bubiz

Quiz multigiocatore in tempo reale, in stile "game show": l'host proietta le domande su uno schermo, i giocatori rispondono dal telefono inserendo un PIN.

Online su https://simonespasiano.github.io/bubiz/ (GitHub Pages dal branch `main`).

## Come si gioca

1. Sul computer collegato al proiettore/TV apri la pagina, scegli **Crea una partita** e poi un quiz.
2. Compaiono un PIN di 6 cifre e un codice QR. I giocatori aprono la stessa pagina dal telefono (o inquadrano il QR), scelgono **Partecipa con un PIN** e scrivono il loro nome.
3. Nella sala d'attesa scegli il **tema grafico** (Classico, Natale, Pasqua, Primavera, Estate, Autunno, Inverno): cambia colori e decorazioni anche sui telefoni dei giocatori. Tocca il nome di un giocatore per rimuoverlo.
4. Premi **Inizia** (o la barra spaziatrice). Ogni domanda ha un timer e si chiude da sola quando hanno risposto tutti. Con "Avanza da solo" (attivo di default) risultati e classifica restano 5 secondi ciascuno e poi parte la domanda successiva.
5. Alla fine c'è il podio.

Punteggio: fino a 1000 punti per risposta giusta (di più se rispondi prima), più 100 punti per ogni risposta giusta consecutiva (massimo +500).

Se l'host ricarica la pagina per sbaglio, in **Crea una partita** compare "Riprendi" e la partita continua da dove era.

## Creare i quiz

Da **Crea una partita → + Nuovo quiz** scrivi domande con 2-4 risposte e il tempo di ciascuna, e scegli un tema (o "Automatico", che segue la data: Natale dal 1° dicembre al 6 gennaio, Pasqua nella settimana prima, altrimenti la stagione).

I quiz sono salvati online su Firebase. Senza accesso restano legati al browser; con **Accedi con Google** li ritrovi su ogni dispositivo. **Esporta** / **Importa JSON** per copie di sicurezza. Formato:

```json
{ "title": "Il mio quiz", "theme": "natale", "questions": [ { "q": "Domanda?", "a": ["Sì", "No"], "c": 0, "t": 20 } ] }
```

`c` è l'indice della risposta corretta (da 0), `t` i secondi, `theme` facoltativo.

## Come funziona

Sito statico (HTML, CSS, JavaScript senza build) + [Firebase](https://firebase.google.com/) Realtime Database e Authentication.

- L'host scrive lo stato della partita in `games/<PIN>`: domanda corrente (senza soluzione), timer, risultati, classifica.
- I giocatori (accesso anonimo) leggono lo stato in tempo reale e scrivono solo la propria risposta in `games/<PIN>/answers/<domanda>/<id>`.
- Le soluzioni stanno in `hostdata/<PIN>`, leggibile solo dall'host. I quiz in `quizzes/<id utente>`, privati.
- Le regole in [`database.rules.json`](database.rules.json) impediscono ai giocatori di toccare la partita, di rispondere due volte, fuori tempo o per qualcun altro.

Tutto passa su HTTPS, quindi funziona anche su reti che bloccano WebRTC.

## Configurare Firebase (una volta sola)

1. Crea un progetto su https://console.firebase.google.com
2. **Authentication** → abilita i provider *Anonimo* e *Google*; in Impostazioni → Domini autorizzati aggiungi `simonespasiano.github.io`.
3. **Realtime Database** → crea il database (posizione europe-west1) → scheda **Regole**: incolla il contenuto di `database.rules.json` e pubblica.
4. **Impostazioni progetto → Le tue app → App web**: copia `firebaseConfig` in `firebase-config.js`.

## Sviluppo locale

Con gli emulatori Firebase (`firebase emulators:start --only auth,database --project demo-bubiz`, con `database.rules.json`) apri `index.html?emu=127.0.0.1`: la pagina usa gli emulatori invece del progetto vero.
