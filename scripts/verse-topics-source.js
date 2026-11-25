// scripts/verse-topics-source.js - Fonte da classificação dos versículos por assunto
//
// Editar AQUI e correr `npm run topics` para gerar src/shared/data/verse-topics.json.
//
// Dois grupos de assuntos:
// - temas gerais (promessa, mandamento, oração…): versículos em que o tema é evidente no texto;
// - as 28 Crenças Fundamentais adventistas: `official` são as referências que o próprio
//   documento oficial cita no fim de cada crença (edição de 2015); `extra` são textos
//   clássicos de estudo bíblico sobre o mesmo assunto.
//
// Das listas oficiais ficaram de fora só os capítulos inteiros que, versículo a versículo,
// não tratam do assunto (Gênesis 5 e 11 na Criação; Gênesis 6–8 no Grande Conflito), o início e
// o fim de Lucas 21 na Segunda Vinda (a oferta da viúva e o remate narrativo: fica 21:5-36) e
// "Rom. 16" na crença 26 (parece gralha do original).
//
// Referências no estilo do documento oficial: "Ps. 119:105; Prov. 30:5, 6; 2 Cor. 6:14-7:1; Gen. 1-2".
// `color` é a cor sugerida; o utilizador pode trocar nas definições.

const GROUPS = [
  { id: 'tema', name: { pt: 'Temas gerais', en: 'General themes', es: 'Temas generales' } },
  { id: 'crenca', name: { pt: 'Crenças adventistas', en: 'Adventist beliefs', es: 'Creencias adventistas' } }
];

// Secções em que a igreja agrupa as 28 crenças (dão a cor sugerida de cada uma)
const SECTIONS = [
  { id: 'deus', from: 1, to: 5, color: 'blue', name: { pt: 'Deus', en: 'God', es: 'Dios' } },
  { id: 'humanidade', from: 6, to: 7, color: 'green', name: { pt: 'A humanidade', en: 'Humanity', es: 'La humanidad' } },
  { id: 'salvacao', from: 8, to: 11, color: 'red', name: { pt: 'A salvação', en: 'Salvation', es: 'La salvación' } },
  { id: 'igreja', from: 12, to: 18, color: 'purple', name: { pt: 'A igreja', en: 'The church', es: 'La iglesia' } },
  { id: 'vida', from: 19, to: 23, color: 'orange', name: { pt: 'A vida cristã', en: 'Christian living', es: 'La vida cristiana' } },
  { id: 'eventos', from: 24, to: 28, color: 'teal', name: { pt: 'Os últimos eventos', en: 'Last-day events', es: 'Los eventos finales' } }
];

const THEMES = [
  {
    id: 'promessa', color: 'yellow', name: { pt: 'Promessa', en: 'Promise', es: 'Promesa' },
    refs: `Gen. 9:13-15; 12:2, 3; 28:15; Exod. 14:14; 33:14; Deut. 31:6, 8; Josh. 1:5, 9; 2 Chron. 7:14;
      Ps. 23:1-6; 27:1; 32:8; 34:7, 18, 19; 37:4, 5; 46:1; 50:15; 55:22; 91:1-16; 103:12; 121:1-8; 145:18, 19;
      Prov. 3:5, 6; Isa. 26:3; 40:29-31; 41:10, 13; 43:1, 2; 49:15, 16; 54:10, 17; Jer. 29:11-13; 31:3; 33:3;
      Lam. 3:22, 23; Mal. 3:10; Matt. 6:33; 7:7, 8; 11:28-30; 28:20; Mark 11:24; Luke 11:9, 10;
      John 6:37; 10:27-29; 14:1-3, 13, 14, 27; 16:33; Acts 1:8; Rom. 8:28, 31, 32, 38, 39; 1 Cor. 10:13;
      2 Cor. 12:9; Phil. 1:6; 4:6, 7, 13, 19; 2 Thess. 3:3; 2 Tim. 1:7; Heb. 13:5, 6; James 1:5; 4:7, 8;
      1 Peter 5:7; 2 Peter 1:4; 3:9; 1 John 1:9; 5:14, 15; Rev. 3:20, 21; 21:3, 4; 22:12`
  },
  {
    id: 'mandamento', color: 'green', name: { pt: 'Mandamento', en: 'Commandment', es: 'Mandamiento' },
    refs: `Exod. 20:1-17; Lev. 19:18; Deut. 5:6-21; 6:4-9; 10:12, 13; Josh. 1:8; Eccl. 12:13; Mic. 6:8;
      Matt. 5:44; 7:12; 22:37-40; 28:19, 20; Mark 12:29-31; Luke 6:27, 28, 31; John 13:34, 35; 14:15, 21; 15:12, 17;
      Rom. 12:9-21; 13:8-10; Gal. 5:14; 6:2; Eph. 4:25-32; 6:1-3; Phil. 2:3, 4; Col. 3:12-17; 1 Thess. 5:14-22;
      James 1:22; 1 Peter 1:15, 16; 1 John 2:3-6; 3:23; 4:21; 5:2, 3; 2 John 6`
  },
  {
    id: 'oracao', color: 'blue', name: { pt: 'Oração', en: 'Prayer', es: 'Oración' },
    refs: `Gen. 18:23-32; 1 Sam. 1:10, 11; 1 Kings 3:5-9; 8:22-30; 2 Kings 19:15-19; 1 Chron. 4:10; 2 Chron. 7:14;
      Neh. 1:4-11; Ps. 4:1; 5:1-3; 17:1, 6; 51:1-12; 55:17; 61:1, 2; 86:1-7; 141:2; 145:18; Dan. 6:10; 9:3-19;
      Jonah 2:1-9; Matt. 6:5-13; 7:7-11; 18:19; 21:22; 26:39, 41; Mark 1:35; 11:24, 25; Luke 5:16; 6:12;
      11:1-13; 18:1-14; 22:41-44; John 14:13, 14; 15:7; 16:23, 24; 17:1-26; Acts 1:14; 2:42; 4:24-31; 12:5;
      Rom. 8:26, 27; 12:12; Eph. 1:16-19; 3:14-19; 6:18; Phil. 4:6; Col. 4:2; 1 Thess. 5:17; 1 Tim. 2:1, 2, 8;
      Heb. 4:16; James 1:5, 6; 5:13-18; 1 Peter 3:12; 1 John 5:14, 15; Jude 20; Rev. 8:3, 4`
  },
  {
    id: 'amor', color: 'pink', name: { pt: 'Amor de Deus', en: 'God\'s love', es: 'Amor de Dios' },
    refs: `Exod. 34:6, 7; Deut. 7:7-9; Ps. 36:5-7; 86:15; 103:8-13, 17; 136:1-3, 26; Isa. 49:15, 16; 54:10;
      Jer. 31:3; Lam. 3:22, 23; Hos. 11:1-4, 8; Mic. 7:18, 19; Zeph. 3:17; John 3:16, 17; 13:1; 15:9, 13; 17:23;
      Rom. 5:5-8; 8:35-39; 2 Cor. 13:14; Gal. 2:20; Eph. 2:4, 5; 3:17-19; Titus 3:4, 5;
      1 John 3:1, 16; 4:7-12, 16, 19; Rev. 1:5`
  },
  {
    id: 'advertencia', color: 'orange', name: { pt: 'Advertência', en: 'Warning', es: 'Advertencia' },
    refs: `Gen. 2:17; Deut. 8:11-14, 19; 30:17, 18; Prov. 14:12; 16:18; Ezek. 3:18, 19; 18:4; 33:8, 9;
      Matt. 7:13-15, 21-23; 12:36; 16:26; 24:4, 5, 11, 24, 42-44; 26:41; Mark 8:36-38; 13:5, 22, 23, 33;
      Luke 12:15, 20, 21; 13:3, 5; 17:1-3; 21:34-36; Acts 20:29-31; Rom. 6:23; 16:17, 18; 1 Cor. 6:9, 10; 10:12;
      Gal. 1:8, 9; 5:19-21; 6:7, 8; Eph. 5:5-7; Col. 2:8; 1 Thess. 5:2, 3, 6; 2 Thess. 2:3; 1 Tim. 4:1; 6:9, 10;
      2 Tim. 3:1-5; 4:3, 4; Heb. 2:1-3; 3:12, 13; 10:26-31; 12:25; James 4:4; 1 Peter 5:8; 2 Peter 2:1-3; 3:3, 17;
      1 John 2:15-17; 4:1; Jude 4; Rev. 3:15-19; 14:9-11; 22:18, 19`
  },
  {
    id: 'profecia', color: 'purple', name: { pt: 'Profecia', en: 'Prophecy', es: 'Profecía' },
    refs: `Gen. 3:15; 49:10; Deut. 18:15, 18; Ps. 22:1, 7, 8, 16-18; Isa. 7:14; 9:6, 7; 11:1-5; 40:3; 53:1-12;
      Jer. 23:5, 6; 31:31-34; Dan. 2:31-45; 7:1-28; 8:1-14; 9:24-27; 12:1-4; Joel 2:28-32; Amos 3:7; Mic. 5:2;
      Zech. 9:9; 12:10; Mal. 3:1; 4:5, 6; Matt. 24:3-44; Luke 21:25-28; Acts 2:16-21; 1 Thess. 4:16, 17;
      2 Thess. 2:3, 4; 2 Peter 1:19-21; 3:10; Rev. 1:1-3, 7; 12:1-17; 13:1-18; 14:6-12; 21:1-5; 22:7, 10, 12, 20`
  },
  {
    id: 'salvacao', color: 'red', name: { pt: 'Salvação, graça e perdão', en: 'Salvation, grace and forgiveness', es: 'Salvación, gracia y perdón' },
    refs: `Ps. 32:1, 2, 5; 51:1-3, 7, 10; 103:3, 4, 10-12; Isa. 1:18; 43:25; 44:22; 45:22; 53:5, 6; 55:6, 7;
      Ezek. 36:26, 27; Mic. 7:18, 19; Matt. 1:21; Luke 15:7, 10, 20-24; 19:10; 23:42, 43;
      John 1:12, 29; 3:3, 5, 16-18, 36; 5:24; 6:47; 10:9; 14:6; Acts 2:38; 3:19; 4:12; 10:43; 16:30, 31;
      Rom. 1:16; 3:23-26; 5:1, 8-11; 6:23; 8:1; 10:9, 10, 13; 1 Cor. 15:3, 4; 2 Cor. 5:17-21; Gal. 2:16;
      Eph. 1:7; 2:8-10; Col. 1:13, 14; 1 Tim. 1:15; 2:4-6; Titus 2:11; 3:5-7; Heb. 7:25; 9:28;
      1 Peter 1:18, 19; 2:24; 1 John 1:7-9; 2:1, 2; 5:11-13; Rev. 1:5`
  },
  {
    id: 'fe', color: 'teal', name: { pt: 'Fé e confiança', en: 'Faith and trust', es: 'Fe y confianza' },
    refs: `Gen. 15:6; Ps. 9:10; 37:3-5; 56:3, 4, 11; 62:8; 118:8; 125:1; Prov. 3:5, 6; Isa. 12:2; 26:3, 4;
      Jer. 17:7, 8; Hab. 2:4; Matt. 8:10, 13, 26; 9:22, 29; 14:29-31; 17:20; 21:21, 22; Mark 5:34, 36; 9:23, 24;
      10:52; 11:22-24; Luke 7:50; 17:5, 6; 18:8; John 11:25, 26, 40; 20:27-29, 31; Rom. 1:17; 4:3, 20, 21; 5:1;
      10:17; 2 Cor. 5:7; Gal. 2:20; 3:11, 26; Eph. 2:8; 6:16; Heb. 10:38; 11:1-40; 12:2; James 1:3, 6; 2:17, 26;
      1 Peter 1:7-9; 1 John 5:4`
  },
  {
    id: 'louvor', color: 'lime', name: { pt: 'Louvor e gratidão', en: 'Praise and thanksgiving', es: 'Alabanza y gratitud' },
    refs: `Exod. 15:1, 2, 11; 1 Chron. 16:8-12, 23-36; 29:10-13; Neh. 9:5, 6; Ps. 8:1-9; 9:1, 2; 19:1; 34:1-3;
      47:1, 2, 6, 7; 63:3, 4; 66:1-4; 92:1, 2; 95:1-7; 96:1-9; 98:1, 4-6; 100:1-5; 103:1-5, 20-22; 107:1, 8;
      113:1-3; 117:1, 2; 118:1, 24, 28, 29; 136:1; 145:1-3, 21; 146:1, 2; 148:1-14; 150:1-6; Isa. 12:4-6; 25:1;
      Dan. 2:20-23; Hab. 3:17, 18; Luke 1:46-55, 68; 2:13, 14; 17:15-18; Rom. 11:33-36; Eph. 1:3; 5:19, 20;
      Phil. 4:4; Col. 3:16, 17; 1 Thess. 5:16, 18; Heb. 13:15; 1 Peter 1:3; Rev. 4:8-11; 5:9-14; 7:10-12; 15:3, 4;
      19:1, 5-7`
  },
  {
    id: 'sabedoria', color: 'brown', name: { pt: 'Sabedoria e conselho', en: 'Wisdom and counsel', es: 'Sabiduría y consejo' },
    refs: `Deut. 4:5, 6; 1 Kings 3:9-12; Job 28:28; Ps. 1:1-3; 19:7; 90:12; 111:10; 119:9, 11, 98-100, 105, 130;
      Prov. 1:7; 2:1-11; 3:7, 13-18; 4:5-7, 23; 9:9, 10; 10:19; 11:2, 14; 12:15; 13:20; 15:1, 22, 33;
      16:3, 9, 16, 24, 32; 17:17, 22, 27, 28; 18:21; 19:20, 21; 22:1, 6; 27:1, 2, 17;
      Eccl. 3:1; 4:9-12; 7:8, 9; 12:1, 13; Isa. 55:8, 9; Jer. 9:23, 24; Dan. 12:3; Matt. 7:24-27; 10:16;
      Luke 14:28-30; Rom. 12:2, 16; 1 Cor. 1:25, 30; 2:6, 7; Eph. 5:15-17; Col. 2:2, 3; 3:16; 4:5, 6;
      James 1:5, 19, 20; 3:13-18`
  }
];

const BELIEFS = [
  {
    number: 1, name: { pt: 'As Escrituras Sagradas', en: 'The Holy Scriptures', es: 'Las Sagradas Escrituras' },
    official: 'Ps. 119:105; Prov. 30:5, 6; Isa. 8:20; John 17:17; 1 Thess. 2:13; 2 Tim. 3:16, 17; Heb. 4:12; 2 Peter 1:20, 21',
    extra: `Deut. 8:3; Josh. 1:8; Ps. 12:6; 19:7-11; 119:9, 11, 89, 130, 160; Isa. 40:8; 55:10, 11; Jer. 15:16;
      Matt. 4:4; 5:18; 24:35; Luke 24:27, 44, 45; John 5:39; 10:35; Acts 17:11; Rom. 15:4; 2 Tim. 3:15;
      James 1:22; 1 Peter 1:23-25; Rev. 1:3; 22:18, 19`
  },
  {
    number: 2, name: { pt: 'A Trindade', en: 'The Trinity', es: 'La Trinidad' },
    official: 'Gen. 1:26; Deut. 6:4; Isa. 6:8; Matt. 28:19; John 3:16; 2 Cor. 1:21, 22; 13:14; Eph. 4:4-6; 1 Peter 1:2',
    extra: 'Gen. 3:22; 11:7; Isa. 48:16; Matt. 3:16, 17; John 1:1, 2; 14:16, 17, 26; 15:26; Acts 5:3, 4; 1 Cor. 12:4-6; Eph. 2:18; Jude 20, 21; Rev. 1:4, 5'
  },
  {
    number: 3, name: { pt: 'O Pai', en: 'The Father', es: 'El Padre' },
    official: 'Gen. 1:1; Deut. 4:35; Ps. 110:1, 4; John 3:16; 14:9; 1 Cor. 15:28; 1 Tim. 1:17; 1 John 4:8; Rev. 4:11',
    extra: `Exod. 34:6, 7; Ps. 103:13; Isa. 64:8; Mal. 2:10; Matt. 5:45, 48; 6:9, 26, 32; 7:11; John 4:23, 24; 5:17, 26;
      6:44; 16:27; 20:17; Rom. 8:15; 2 Cor. 1:3; Eph. 1:3; 4:6; James 1:17; 1 John 3:1`
  },
  {
    number: 4, name: { pt: 'O Filho', en: 'The Son', es: 'El Hijo' },
    official: `Isa. 53:4-6; Dan. 9:25-27; Luke 1:35; John 1:1-3, 14; 5:22; 10:30; 14:1-3, 9, 13; Rom. 6:23; 1 Cor. 15:3, 4;
      2 Cor. 3:18; 5:17-19; Phil. 2:5-11; Col. 1:15-19; Heb. 2:9-18; 8:1, 2`,
    extra: `Isa. 7:14; 9:6; Mic. 5:2; Matt. 1:21-23; 16:16; Mark 1:1; John 1:18, 29; 8:58; 20:28, 31; Acts 4:12; Rom. 9:5;
      Gal. 4:4; Col. 2:9; 1 Tim. 2:5; 3:16; Titus 2:13; Heb. 1:1-3, 8; 4:15; 13:8; 1 John 5:20; Rev. 1:17, 18`
  },
  {
    number: 5, name: { pt: 'O Espírito Santo', en: 'The Holy Spirit', es: 'El Espíritu Santo' },
    official: `Gen. 1:1, 2; 2 Sam. 23:2; Ps. 51:11; Isa. 61:1; Luke 1:35; 4:18; John 14:16-18, 26; 15:26; 16:7-13; Acts 1:8;
      5:3; 10:38; Rom. 5:5; 1 Cor. 12:7-11; 2 Cor. 3:18; 2 Peter 1:21`,
    extra: `Ezek. 36:26, 27; Joel 2:28, 29; Zech. 4:6; Matt. 12:31, 32; Luke 11:13; John 3:5-8; 7:37-39; Acts 2:1-4, 38; 4:31;
      Rom. 8:9, 11, 14, 16, 26; 1 Cor. 2:10-12; 3:16; 6:19; Gal. 5:16, 22, 23; Eph. 1:13, 14; 4:30; 5:18; Titus 3:5`
  },
  {
    number: 6, name: { pt: 'A Criação', en: 'Creation', es: 'La Creación' },
    official: 'Gen. 1-2; Exod. 20:8-11; Ps. 19:1-6; 33:6, 9; 104; Isa. 45:12, 18; Acts 17:24; Col. 1:16; Heb. 1:2; 11:3; Rev. 10:6; 14:7',
    extra: `Neh. 9:6; Job 38:4-7; Ps. 8:3, 4; 95:6; 100:3; 148:5; Isa. 40:26, 28; 42:5; Jer. 10:12; 32:17; Mark 10:6;
      John 1:1-3; Rom. 1:20; Eph. 3:9; Heb. 1:10; Rev. 4:11`
  },
  {
    number: 7, name: { pt: 'A Natureza da Humanidade', en: 'The Nature of Humanity', es: 'La naturaleza de la humanidad' },
    official: `Gen. 1:26-28; 2:7, 15; 3; Ps. 8:4-8; 51:5, 10; 58:3; Jer. 17:9; Acts 17:24-28; Rom. 5:12-17; 2 Cor. 5:19, 20;
      Eph. 2:3; 1 Thess. 5:23; 1 John 3:4; 4:7, 8, 11, 20`,
    extra: `Gen. 5:1, 2; Job 14:4; Ps. 100:3; 139:13-16; Eccl. 7:20, 29; 12:7; Isa. 53:6; 64:6; Ezek. 18:4;
      Rom. 3:10-12, 23; 6:23; 7:18-25; 1 Cor. 15:21, 22, 45-49; Eph. 2:1-3; Col. 3:10; James 3:9`
  },
  {
    number: 8, name: { pt: 'O Grande Conflito', en: 'The Great Controversy', es: 'El gran conflicto' },
    official: `Gen. 3; Job 1:6-12; Isa. 14:12-14; Ezek. 28:12-18; Rom. 1:19-32; 3:4; 5:12-21; 8:19-22; 1 Cor. 4:9; Heb. 1:14;
      1 Peter 5:8; 2 Peter 3:6; Rev. 12:4-9`,
    extra: `Job 2:1-7; Zech. 3:1, 2; Matt. 4:1-11; 13:24-30, 37-39; Luke 10:18; John 8:44; 12:31; 2 Cor. 4:4; 11:14;
      Eph. 6:11, 12; Col. 2:15; Heb. 2:14; James 4:7; 1 John 3:8; Jude 9; Rev. 12:10-12, 17; 20:10`
  },
  {
    number: 9, name: { pt: 'Vida, Morte e Ressurreição de Cristo', en: 'The Life, Death, and Resurrection of Christ', es: 'La vida, muerte y resurrección de Cristo' },
    official: `Gen. 3:15; Ps. 22:1; Isa. 53; John 3:16; 14:30; Rom. 1:4; 3:25; 4:25; 8:3, 4; 1 Cor. 15:3, 4, 20-22;
      2 Cor. 5:14, 15, 19-21; Phil. 2:6-11; Col. 2:15; 1 Peter 2:21, 22; 1 John 2:2; 4:10`,
    extra: `Matt. 27:45-54; 28:1-10; Mark 10:45; 15:33-39; 16:1-8; Luke 23:33-46; 24:1-8, 36-48; John 1:29; 10:17, 18;
      11:25; 19:16-30; 20:1-18; Acts 2:22-24, 32; 4:10-12; Rom. 5:6-10; 6:4, 9; 1 Cor. 15:12-19; Gal. 3:13; Eph. 1:7;
      Heb. 2:9, 14, 15; 9:26-28; 10:10-14; 1 Peter 1:18-21; 3:18; Rev. 1:18; 5:9, 12`
  },
  {
    number: 10, name: { pt: 'A Experiência da Salvação', en: 'The Experience of Salvation', es: 'La experiencia de la salvación' },
    official: `Gen. 3:15; Isa. 45:22; 53; Jer. 31:31-34; Ezek. 33:11; 36:25-27; Hab. 2:4; Mark 9:23, 24; John 3:3-8, 16; 16:8;
      Rom. 3:21-26; 8:1-4, 14-17; 5:6-10; 10:17; 12:2; 2 Cor. 5:17-21; Gal. 1:4; 3:13, 14, 26; 4:4-7; Eph. 2:4-10;
      Col. 1:13, 14; Titus 3:3-7; Heb. 8:7-12; 1 Peter 1:23; 2:21, 22; 2 Peter 1:3, 4; Rev. 13:8`,
    extra: `Ps. 32:1, 2; 51:1-13; Isa. 1:18; 55:7; Luke 15:11-24; 18:13, 14; 19:10; John 1:12, 13; 5:24; 6:37;
      Acts 2:37, 38; 3:19; 16:30, 31; Rom. 1:16, 17; 4:5; 5:1, 2; 6:1-14, 23; 10:9-13; 1 Cor. 6:11; Gal. 2:16, 20;
      Eph. 1:7; Phil. 1:6; 2:12, 13; 3:9; 1 John 1:9; 3:1, 2; 5:11-13`
  },
  {
    number: 11, name: { pt: 'Crescimento em Cristo', en: 'Growing in Christ', es: 'El crecimiento en Cristo' },
    official: `1 Chron. 29:11; Ps. 1:1, 2; 23:4; 77:11, 12; Matt. 20:25-28; 25:31-46; Luke 10:17-20; John 20:21; Rom. 8:38, 39;
      2 Cor. 3:17, 18; Gal. 5:22-25; Eph. 5:19, 20; 6:12-18; Phil. 3:7-14; Col. 1:13, 14; 2:6, 14, 15;
      1 Thess. 5:16-18, 23; Heb. 10:25; James 1:27; 2 Peter 2:9; 3:18; 1 John 4:4`,
    extra: `Ps. 119:11; Matt. 6:33; Luke 9:23; John 15:1-8; Rom. 6:11-14; 12:1, 2; 1 Cor. 9:24-27; 2 Cor. 4:16; 5:17;
      Gal. 2:20; Eph. 3:16-19; 4:13-15, 22-24; Phil. 1:6, 9-11; 2:12, 13; 4:13; Col. 3:1-4, 16, 17; 1 Thess. 4:3;
      2 Tim. 2:15; Heb. 12:1, 2; James 4:7, 8; 1 Peter 2:2; 2 Peter 1:5-8`
  },
  {
    number: 12, name: { pt: 'A Igreja', en: 'The Church', es: 'La iglesia' },
    official: `Gen. 12:1-3; Exod. 19:3-7; Matt. 16:13-20; 18:18; 28:19, 20; Acts 2:38-42; 7:38; 1 Cor. 1:2; Eph. 1:22, 23;
      2:19-22; 3:8-11; 5:23-27; Col. 1:17, 18; 1 Peter 2:9`,
    extra: `Matt. 18:15-17, 19, 20; John 10:16; Acts 2:43-47; 20:28; Rom. 12:4, 5; 1 Cor. 3:11, 16; 12:12, 13, 27;
      Eph. 4:11-13; 1 Tim. 3:15; Heb. 10:24, 25; 12:22, 23; 1 Peter 2:4, 5, 10; Rev. 1:20; 19:7, 8`
  },
  {
    number: 13, name: { pt: 'O Remanescente e Sua Missão', en: 'The Remnant and Its Mission', es: 'El remanente y su misión' },
    official: `Dan. 7:9-14; Isa. 1:9; 11:11; Jer. 23:3; Mic. 2:12; 2 Cor. 5:10; 1 Peter 1:16-19; 4:17; 2 Peter 3:10-14;
      Jude 3, 14; Rev. 12:17; 14:6-12; 18:1-4`,
    extra: 'Isa. 10:20-22; 37:31, 32; Joel 2:32; Zeph. 3:13; Matt. 24:14; 28:18-20; Rom. 9:27; 11:5; Rev. 10:11; 14:1-5'
  },
  {
    number: 14, name: { pt: 'Unidade no Corpo de Cristo', en: 'Unity in the Body of Christ', es: 'La unidad en el cuerpo de Cristo' },
    official: `Ps. 133:1; Matt. 28:19, 20; John 17:20-23; Acts 17:26, 27; Rom. 12:4, 5; 1 Cor. 12:12-14; 2 Cor. 5:16, 17;
      Gal. 3:27-29; Eph. 2:13-16; 4:3-6, 11-16; Col. 3:10-15`,
    extra: `John 13:34, 35; 17:11; Acts 2:44-47; 4:32; 10:34, 35; Rom. 12:10, 16; 15:5-7; 1 Cor. 1:10; 12:25-27;
      Eph. 4:1, 2; Phil. 2:1-4; 1 Peter 3:8; 1 John 1:7`
  },
  {
    number: 15, name: { pt: 'O Batismo', en: 'Baptism', es: 'El bautismo' },
    official: 'Matt. 28:19, 20; Acts 2:38; 16:30-33; 22:16; Rom. 6:1-6; Gal. 3:27; Col. 2:12, 13',
    extra: `Matt. 3:5, 6, 13-17; Mark 1:4, 5, 9-11; 16:15, 16; Luke 3:21, 22; John 3:5, 22, 23; Acts 2:41; 8:12, 35-39;
      9:18; 10:47, 48; 18:8; 19:1-5; Rom. 6:7-11; 1 Cor. 12:13; Eph. 4:5; 1 Peter 3:21`
  },
  {
    number: 16, name: { pt: 'A Ceia do Senhor', en: 'The Lord\'s Supper', es: 'La Cena del Señor' },
    official: 'Matt. 26:17-30; John 6:48-63; 13:1-17; 1 Cor. 10:16, 17; 11:23-30; Rev. 3:20',
    extra: 'Mark 14:22-25; Luke 22:14-20; Acts 2:42, 46; 20:7; 1 Cor. 5:7, 8'
  },
  {
    number: 17, name: { pt: 'Dons e Ministérios Espirituais', en: 'Spiritual Gifts and Ministries', es: 'Los dones y ministerios espirituales' },
    official: 'Acts 6:1-7; Rom. 12:4-8; 1 Cor. 12:7-11, 27, 28; Eph. 4:8, 11-16; 1 Tim. 3:1-13; 1 Peter 4:10, 11',
    extra: `Exod. 31:1-6; Matt. 25:14-30; Acts 2:1-11; 13:1-3; 1 Cor. 12:1-6, 12-26, 29-31; 13:1-3, 8-10; 14:1, 12, 26, 33, 40;
      Eph. 4:7; 1 Tim. 4:14; 2 Tim. 1:6; Titus 1:5-9; Heb. 2:4`
  },
  {
    number: 18, name: { pt: 'O Dom de Profecia', en: 'The Gift of Prophecy', es: 'El don de profecía' },
    official: 'Num. 12:6; 2 Chron. 20:20; Amos 3:7; Joel 2:28, 29; Acts 2:14-21; 2 Tim. 3:16, 17; Heb. 1:1-3; Rev. 12:17; 19:10; 22:8, 9',
    extra: `Deut. 18:18-22; 1 Sam. 3:19, 20; 9:9; Prov. 29:18; Isa. 8:20; Jer. 28:9; Hos. 12:10, 13; Matt. 7:15-20; Luke 1:70;
      1 Cor. 14:1, 3; Eph. 4:11; 1 Thess. 5:19-21; 2 Peter 1:19-21; 1 John 4:1-3`
  },
  {
    number: 19, name: { pt: 'A Lei de Deus', en: 'The Law of God', es: 'La ley de Dios' },
    official: `Exod. 20:1-17; Deut. 28:1-14; Ps. 19:7-14; 40:7, 8; Matt. 5:17-20; 22:36-40; John 14:15; 15:7-10; Rom. 8:3, 4;
      Eph. 2:8-10; Heb. 8:8-10; 1 John 2:3; 5:3; Rev. 12:17; 14:12`,
    extra: `Exod. 31:18; Deut. 4:13; Ps. 1:1, 2; 111:7, 8; 119:1, 18, 44, 97, 142, 165, 172; Prov. 28:9; Eccl. 12:13, 14;
      Isa. 42:21; Matt. 19:16-19; Luke 16:17; John 14:21; Rom. 2:13; 3:20, 31; 6:14, 15; 7:7, 12, 14, 22; 13:8-10;
      1 Cor. 7:19; Gal. 3:24; James 1:25; 2:8-12; 1 John 3:4; 5:2`
  },
  {
    number: 20, name: { pt: 'O Sábado', en: 'The Sabbath', es: 'El sábado' },
    official: `Gen. 2:1-3; Exod. 20:8-11; 31:13-17; Lev. 23:32; Deut. 5:12-15; Isa. 56:5, 6; 58:13, 14; Ezek. 20:12, 20;
      Matt. 12:1-12; Mark 1:32; Luke 4:16; Heb. 4:1-11`,
    extra: `Exod. 16:22-30; Lev. 23:3; Neh. 13:15-22; Isa. 56:1-4, 7; 66:22, 23; Matt. 24:20; 28:1; Mark 2:27, 28; 16:1, 2;
      Luke 6:5; 23:54-56; Acts 13:14, 42-44; 16:13; 17:2; 18:4`
  },
  {
    number: 21, name: { pt: 'Mordomia', en: 'Stewardship', es: 'La mayordomía' },
    official: `Gen. 1:26-28; 2:15; 1 Chron. 29:14; Haggai 1:3-11; Mal. 3:8-12; Matt. 23:23; Rom. 15:26, 27; 1 Cor. 9:9-14;
      2 Cor. 8:1-15; 9:7`,
    extra: `Gen. 14:20; 28:20-22; Lev. 27:30, 32; Deut. 8:17, 18; Ps. 24:1; 50:10-12; 116:12; Prov. 3:9, 10; 11:24, 25;
      Haggai 2:8; Matt. 6:19-21, 24; 25:14-30; Mark 12:41-44; Luke 6:38; 12:15-21; 16:10-13; 21:1-4; Acts 20:35;
      1 Cor. 4:1, 2; 16:2; 2 Cor. 9:6, 8; 1 Tim. 6:6-10, 17-19; 1 Peter 4:10`
  },
  {
    number: 22, name: { pt: 'Conduta Cristã', en: 'Christian Behavior', es: 'La conducta cristiana' },
    official: `Gen. 7:2; Exod. 20:15; Lev. 11:1-47; Ps. 106:3; Rom. 12:1, 2; 1 Cor. 6:19, 20; 10:31; 2 Cor. 6:14-7:1; 10:5;
      Eph. 5:1-21; Phil. 2:4; 4:8; 1 Tim. 2:9, 10; Titus 2:11, 12; 1 Peter 3:1-4; 1 John 2:6; 3 John 2`,
    extra: `Deut. 14:3-20; Prov. 20:1; 23:29-32; Isa. 55:2; Dan. 1:8; Matt. 5:13-16; Rom. 13:13, 14; 14:17; 1 Cor. 3:16, 17;
      9:25-27; Gal. 5:19-23; Eph. 4:29-32; Col. 3:1-10, 17; 1 Thess. 4:3-7; 5:22, 23; 1 Tim. 4:12; James 1:27;
      1 Peter 1:14-16; 2:11, 12; 1 John 2:15-17`
  },
  {
    number: 23, name: { pt: 'Matrimônio e Família', en: 'Marriage and the Family', es: 'El matrimonio y la familia' },
    official: `Gen. 2:18-25; Exod. 20:12; Deut. 6:5-9; Prov. 22:6; Mal. 4:5, 6; Matt. 5:31, 32; 19:3-9, 12; Mark 10:11, 12;
      John 2:1-11; 1 Cor. 7:7, 10, 11; 2 Cor. 6:14; Eph. 5:21-33; 6:1-4`,
    extra: `Gen. 1:27, 28; Josh. 24:15; Ps. 127:1, 3-5; 128:1-4; Prov. 5:18, 19; 18:22; 19:14; 31:10-12, 26-30; Eccl. 9:9;
      Song 8:6, 7; Mal. 2:14-16; Mark 10:6-9; 1 Cor. 7:2-5, 39; Col. 3:18-21; 1 Tim. 5:8; Titus 2:3-5;
      Heb. 13:4; 1 Peter 3:1-7`
  },
  {
    number: 24, name: { pt: 'O Ministério de Cristo no Santuário Celestial', en: 'Christ\'s Ministry in the Heavenly Sanctuary', es: 'El ministerio de Cristo en el Santuario celestial' },
    official: `Lev. 16; Num. 14:34; Ezek. 4:6; Dan. 7:9-27; 8:13, 14; 9:24-27; Heb. 1:3; 2:16, 17; 4:14-16; 8:1-5; 9:11-28;
      10:19-22; Rev. 8:3-5; 11:19; 14:6, 7; 20:12; 14:12; 22:11, 12`,
    extra: `Exod. 25:8, 9, 40; Lev. 17:11; 23:27-29; Eccl. 12:14; Acts 17:31; Rom. 8:34; 1 Tim. 2:5;
      Heb. 6:19, 20; 7:24-27; 9:1-10; 1 Peter 4:17; 1 John 2:1; Rev. 1:12, 13; 3:5`
  },
  {
    number: 25, name: { pt: 'A Segunda Vinda de Cristo', en: 'The Second Coming of Christ', es: 'La segunda venida de Cristo' },
    official: `Matt. 24; Mark 13; Luke 21:5-36; John 14:1-3; Acts 1:9-11; 1 Cor. 15:51-54; 1 Thess. 4:13-18; 5:1-6; 2 Thess. 1:7-10;
      2:8; 2 Tim. 3:1-5; Titus 2:13; Heb. 9:28; Rev. 1:7; 14:14-20; 19:11-21`,
    extra: `Ps. 50:3-5; Isa. 25:9; Dan. 2:44; Matt. 16:27; 25:31-34; 26:64; Luke 12:40; 17:24-30; Acts 3:19-21;
      1 Cor. 1:7, 8; Phil. 3:20, 21; Col. 3:4; 1 Thess. 1:10; 5:23; 2 Tim. 4:1, 8; Heb. 10:37; James 5:7, 8;
      1 Peter 1:13; 2 Peter 3:3, 4, 9-12; 1 John 2:28; 3:2, 3; Jude 14, 15; Rev. 3:11; 6:14-17; 16:15; 22:7, 12, 20`
  },
  {
    number: 26, name: { pt: 'Morte e Ressurreição', en: 'Death and Resurrection', es: 'La muerte y la resurrección' },
    official: `Job 19:25-27; Ps. 146:3, 4; Eccl. 9:5, 6, 10; Dan. 12:2, 13; Isa. 25:8; John 5:28, 29; 11:11-14; Rom. 6:23;
      1 Cor. 15:51-54; Col. 3:4; 1 Thess. 4:13-17; 1 Tim. 6:15; Rev. 20:1-10`,
    extra: `Gen. 2:7; 3:19; Job 14:10-15, 21; Ps. 6:5; 13:3; 115:17; Eccl. 3:19, 20; 12:7; Isa. 26:19; 38:18, 19;
      Ezek. 18:4, 20; Matt. 9:24; 10:28; 27:52, 53; John 6:39, 40, 44, 54; 11:23-26, 43, 44; Acts 2:29, 34; 24:15;
      1 Cor. 15:12-23, 35-44, 55-57; Phil. 3:20, 21; 1 Tim. 6:16; 2 Tim. 4:6-8; Heb. 9:27; 11:39, 40;
      Rev. 1:18; 14:13; 20:12-15`
  },
  {
    number: 27, name: { pt: 'O Milênio e o Fim do Pecado', en: 'The Millennium and the End of Sin', es: 'El milenio y el fin del pecado' },
    official: 'Jer. 4:23-26; Ezek. 28:18, 19; Mal. 4:1; 1 Cor. 6:2, 3; Rev. 20; 21:1-5',
    extra: 'Ps. 37:9-11, 20; Isa. 24:1-6, 19-22; Jer. 25:33; Obad. 16; Nah. 1:9; Mal. 4:2, 3; Matt. 25:41; 2 Thess. 1:7-9; 2 Peter 3:7, 10; Rev. 19:19-21; 21:8'
  },
  {
    number: 28, name: { pt: 'A Nova Terra', en: 'The New Earth', es: 'La Tierra Nueva' },
    official: 'Isa. 35; 65:17-25; Matt. 5:5; 2 Peter 3:13; Rev. 11:15; 21:1-7; 22:1-5',
    extra: `Ps. 37:11, 29; Isa. 11:6-9; 32:17, 18; 33:24; 51:11; 66:22, 23; Dan. 7:18, 27; Mic. 4:3, 4; Matt. 25:34;
      John 14:2, 3; 1 Cor. 2:9; Phil. 3:20; Heb. 11:10, 13-16; 13:14; Rev. 2:7; 3:12, 21; 7:15-17; 21:9-27; 22:14`
  }
];

module.exports = { GROUPS, SECTIONS, THEMES, BELIEFS };
