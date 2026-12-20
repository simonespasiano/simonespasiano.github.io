# Bubiz

Quiz multigiocatore in tempo reale, in stile "game show": l'host proietta le domande su uno schermo, i giocatori rispondono dal telefono inserendo un PIN.

Online su https://simonespasiano.github.io/bubiz/

## Come si gioca

1. Sul computer collegato al proiettore/TV apri la pagina e scegli **Crea una partita**, poi un quiz.
2. Compare un PIN di 6 cifre e un codice QR. I giocatori aprono la stessa pagina dal telefono (o inquadrano il QR), scelgono **Partecipa con un PIN** e scrivono il loro nome.
3. Premi **Inizia** (o la barra spaziatrice). Ogni domanda ha un timer; la domanda si chiude da sola quando hanno risposto tutti.
4. Dopo ogni domanda vedi quante persone hanno scelto ogni risposta e la classifica. Alla fine c'è il podio.

Punteggio: fino a 1000 punti per risposta giusta (di più se rispondi prima), più 100 punti per ogni risposta giusta consecutiva (massimo +500).

## Creare i quiz

Da **Crea una partita → + Nuovo quiz** puoi scrivere domande con 2-4 risposte e il tempo per ciascuna. I quiz restano salvati nel browser dell'host; con **Esporta** / **Importa JSON** li sposti su un altro dispositivo. Formato:

```json
{ "title": "Il mio quiz", "questions": [ { "q": "Domanda?", "a": ["Sì", "No"], "c": 0, "t": 20 } ] }
```

`c` è l'indice della risposta corretta (da 0), `t` i secondi.

## Come funziona

È un sito statico: nessun server applicativo. Il browser dell'host fa da "server" e i telefoni dei giocatori si collegano direttamente a lui via WebRTC, usando [PeerJS](https://peerjs.com/) (1.5.5, in `vendor/`) e il suo server di segnalazione pubblico gratuito solo per far incontrare i dispositivi. Per questo la pagina dell'host deve restare aperta per tutta la partita.

Su alcune reti aziendali o scolastiche molto chiuse WebRTC può essere bloccato: in quel caso i giocatori non riescono a entrare.

Per provarlo in locale con un server di segnalazione proprio: `npx peerjs --port 9000` e apri `index.html?peerhost=127.0.0.1&peerport=9000&peersecure=0`.
