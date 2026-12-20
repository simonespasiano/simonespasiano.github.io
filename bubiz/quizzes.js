// Quiz di esempio. Formato: { id, title, questions: [{ q, a: [2-4 risposte], c: indice corretta, t: secondi }] }
window.SAMPLE_QUIZZES = [
  {
    id: "sample-cultura",
    title: "Cultura generale",
    questions: [
      { q: "Qual è la capitale dell'Australia?", a: ["Sydney", "Canberra", "Melbourne", "Perth"], c: 1, t: 20 },
      { q: "Chi ha dipinto la Gioconda?", a: ["Michelangelo", "Raffaello", "Leonardo da Vinci", "Caravaggio"], c: 2, t: 20 },
      { q: "Quanti sono i pianeti del Sistema Solare?", a: ["7", "8", "9", "10"], c: 1, t: 15 },
      { q: "Qual è l'elemento chimico con simbolo O?", a: ["Oro", "Osmio", "Ossigeno", "Ozono"], c: 2, t: 15 },
      { q: "In che anno è caduto il Muro di Berlino?", a: ["1985", "1989", "1991", "1993"], c: 1, t: 20 },
      { q: "Il pomodoro è botanicamente un frutto.", a: ["Vero", "Falso"], c: 0, t: 10 },
      { q: "Qual è l'oceano più grande?", a: ["Atlantico", "Indiano", "Artico", "Pacifico"], c: 3, t: 15 },
      { q: "Chi ha scritto la Divina Commedia?", a: ["Petrarca", "Boccaccio", "Dante Alighieri", "Manzoni"], c: 2, t: 15 }
    ]
  },
  {
    id: "sample-italia",
    title: "Geografia d'Italia",
    questions: [
      { q: "Qual è il fiume più lungo d'Italia?", a: ["Tevere", "Adige", "Po", "Arno"], c: 2, t: 15 },
      { q: "Qual è la regione più grande d'Italia?", a: ["Piemonte", "Sicilia", "Sardegna", "Toscana"], c: 1, t: 20 },
      { q: "Quale lago è il più grande d'Italia?", a: ["Lago Maggiore", "Lago di Como", "Lago Trasimeno", "Lago di Garda"], c: 3, t: 15 },
      { q: "Qual è il capoluogo della Puglia?", a: ["Lecce", "Bari", "Taranto", "Foggia"], c: 1, t: 15 },
      { q: "L'Etna si trova in Sicilia.", a: ["Vero", "Falso"], c: 0, t: 10 },
      { q: "Quante sono le regioni italiane?", a: ["18", "19", "20", "21"], c: 2, t: 15 }
    ]
  }
];
