// Test di regressione di PostiClasse (servono solo a chi sviluppa).
// Uso: npm install --no-save playwright && npx playwright install chromium && node test/regressioni.cjs
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

const FILE = process.argv[2] || path.join(__dirname, "..", "postiClasse.html");
const SAVE_MS = 1200; // più del ritardo dell'autosalvataggio

const genera = async (p) => {
  await p.click("#btnGenerate");
  await p.waitForFunction(() => !currentWorker, null, { timeout: 30000 });
};
const testo = (p, id) => p.textContent("#" + id);
const posti = (p) => p.evaluate(() => state.posti && [...state.posti]);
const valida = async (p) => assert.match(await testo(p, "status"), /Disposizione valida/);
const ricarica = async (p) => { await p.waitForTimeout(SAVE_MS); await p.reload(); };

const tests = {
  "la validità segue i vincoli modificati": async (p) => {
    await genera(p);
    await valida(p);
    const [a, b] = await posti(p);
    await p.fill("#gruppiNonAmmessi", `${a},${b}`);
    await p.waitForTimeout(400);
    assert.match(await testo(p, "status"), /non valida/);
    await p.fill("#gruppiNonAmmessi", "");
    await p.waitForTimeout(400);
    await valida(p);
    await p.fill("#gruppiNonAmmessi", "x,y");
    await p.waitForTimeout(400);
    assert.match(await testo(p, "status"), /da correggere/);
  },
  "i builder vengono salvati": async (p) => {
    await p.click("#btnAddVicinanza");
    await p.click("#btnAddBloc");
    await p.click("#btnAddRC");
    await p.check('#gruppoCheckList input[value="4"]');
    await p.check('#gruppoCheckList input[value="5"]');
    await p.click("#btnAddToGroup");
    await p.waitForTimeout(SAVE_MS);
    await p.click("#btnSaveGroup");
    await ricarica(p);
    assert.equal(await p.inputValue("#vicinanze"), "1:3,6,2\n2:3,4,12");
    assert.equal(await p.inputValue("#postiBloccati"), "1:1");
    assert.equal(await p.inputValue("#rigaColonna"), "1:R1");
    assert.equal(await p.inputValue("#gruppiNonAmmessi"), "4,5");
    await p.click(".blocRemove");
    await p.click(".savedGroupDel");
    await ricarica(p);
    assert.equal(await p.inputValue("#postiBloccati"), "");
    assert.equal(await p.inputValue("#gruppiNonAmmessi"), "");
  },
  "l'editor dei banchi viene salvato e ripristinato": async (p) => {
    await genera(p);
    const prima = await posti(p);
    await p.click('text="+ Riga"');
    await p.locator(".layoutEditorCell").first().click();
    assert.equal(await p.locator("#blocPosto option").count(), 27);
    await ricarica(p);
    assert.equal(await p.inputValue("#layout"), "c1c10cc11\n11c111c11\n11c111c11\n111111111");
    assert.equal(await p.locator(".layoutEditorCell").count(), 36);
    assert.deepEqual(await posti(p), prima); // la disposizione usa ancora il suo layout
    await valida(p);
  },
  "nessun alunno fantasma se la lista ha salti": async (p) => {
    const lista = await p.inputValue("#lista");
    await p.fill("#lista", lista.replace(/^7\t.*\n/m, ""));
    await genera(p);
    assert.equal(await p.inputValue("#nStudents"), "18");
    const seduti = (await posti(p)).filter(Boolean).sort((a, b) => a - b);
    assert.equal(seduti.length, 18);
    assert.ok(!seduti.includes(7) && seduti.includes(19));
    await valida(p);
    assert.equal(await p.locator('#blocStudente option[value="7"]').count(), 0);
  },
  "senza lista vale il numero di alunni": async (p) => {
    await p.fill("#lista", "");
    await p.fill("#nStudents", "15");
    await genera(p);
    assert.equal((await posti(p)).filter(Boolean).length, 15);
  },
  "i vincoli impossibili sono segnalati subito": async (p, dialoghi) => {
    await genera(p);
    const prima = await posti(p);
    const casi = [
      { postiBloccati: "1:1", rigaColonna: "1:R3", atteso: /posto fisso non si trova/ },
      { postiBloccati: "1:1\n2:1", atteso: /sono 2 alunni ma i posti ammessi per loro sono solo 1 \(1\)/ },
      { postiBloccati: "1:1,2\n2:1,2\n3:1,2", atteso: /sono 3 alunni/ },
      { postiBloccati: "1:99", atteso: /posto 99 non esiste/ },
      { postiBloccati: "50:1", atteso: /50 in "Posti fissi" non è tra gli alunni/ },
      { rigaColonna: "1:R9", atteso: /non ci sono posti assegnabili/ },
      { vicinanze: "1:2", gruppiNonAmmessi: "1,2", atteso: /gruppi non ammessi lo vietano/ },
    ];
    for (const { atteso, ...campi } of casi) {
      for (const id of ["vicinanze", "postiBloccati", "rigaColonna", "gruppiNonAmmessi"]) {
        await p.fill("#" + id, campi[id] || "");
      }
      await p.click("#btnGenerate");
      assert.match(dialoghi.pop() || "", atteso);
      assert.deepEqual(await posti(p), prima);
    }
  },
  "posto fisso e riga compatibili sono rispettati": async (p) => {
    await p.fill("#postiBloccati", "1:1,13");
    await p.fill("#rigaColonna", "1:R3\n5:C1");
    await genera(p);
    assert.equal((await posti(p))[12], 1);
    await valida(p);
  },
  "l'impossibilità dimostrata non aspetta il timeout e tiene l'anteprima": async (p) => {
    await genera(p);
    const prima = await posti(p);
    // 1 e 2 fissi in banchi vicini ma nello stesso gruppo
    await p.fill("#vicinanze", "");
    await p.fill("#postiBloccati", "1:1\n2:2");
    await p.fill("#gruppiNonAmmessi", "1,2");
    const inizio = Date.now();
    await genera(p);
    assert.ok(Date.now() - inizio < 10000);
    assert.match(await testo(p, "output"), /Non esiste una disposizione[^]*disposizione precedente/);
    assert.deepEqual(await posti(p), prima);
    assert.ok((await p.locator(".cell.seat").count()) > 0);
  },
  "gli scambi restano nello storico": async (p) => {
    await genera(p);
    await genera(p);
    await p.locator(".cell.seat").nth(0).click();
    await p.locator(".cell.seat").nth(5).click();
    const scambiata = await posti(p);
    await p.click("#btnPrev");
    assert.notDeepEqual(await posti(p), scambiata);
    await p.click("#btnNext");
    assert.deepEqual(await posti(p), scambiata);
  },
  "i nomi non vengono eseguiti come HTML": async (p) => {
    const nome = '<img src=x onerror="window.eseguito=1">';
    await p.fill("#lista", `1\t${nome}\n2\tAnna`);
    await p.fill("#vicinanze", "");
    await p.fill("#layout", "11");
    await genera(p);
    await p.fill("#gruppiNonAmmessi", "1,2");
    await p.waitForTimeout(500);
    assert.ok((await testo(p, "statusDetails")).includes(nome));
    assert.equal(await p.evaluate(() => window.eseguito), undefined);
  },
  "esportazione e importazione": async (p) => {
    await p.fill("#layout", "111111\n111111\n1111c1\n111111");
    await genera(p);
    const prima = await posti(p);
    const [download] = await Promise.all([p.waitForEvent("download"), p.click("#btnExport")]);
    const file = await download.path();
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.setInputFiles("#fileImport", file);
    await p.waitForFunction(() => state.posti);
    assert.deepEqual(await posti(p), prima);
    assert.equal(await p.locator(".layoutEditorCell").count(), 24);
    await valida(p);
  },
  "la rotazione evita vicini di banco e fondo già avuti": async (p) => {
    await p.fill("#vicinanze", "");
    await p.fill("#gruppiNonAmmessi", "14,15,16,18");
    for (let i = 0; i < 3; i++) {
      await genera(p);
      await valida(p);
      if (i > 0) {
        const info = await testo(p, "rotazioneInfo");
        assert.match(info, /nessuna coppia di vicini di banco già vista/);
        assert.match(info, /nessuno in fondo per due volte di seguito/);
      }
      await p.click("#btnUsata");
      assert.ok(await p.isDisabled("#btnUsata"));
    }
    await ricarica(p);
    assert.equal(await p.locator(".archivioVoce").count(), 3);
    await p.locator(".archivioMostra").first().click();
    assert.deepEqual(await posti(p), await p.evaluate(() => state.archivio[0].posti));
  },
  "la rotazione segue i nomi se la lista è rinumerata": async (p) => {
    const mappa = await p.evaluate(() => postiConNumeriAttuali(
      { posti: [1, 2, 3, 4, 0], nomi: { 1: "Anna", 2: "Bruno", 3: "Carla", 4: "Dino" } },
      { 1: "Bruno", 2: "carla", 4: "Dino Verdi", 5: "Elio" }));
    assert.deepEqual(mappa, [0, 1, 2, 4, 0]);
  },
  "gli alunni bloccati restano al loro posto": async (p, dialoghi) => {
    await genera(p);
    const prima = await posti(p);
    for (const i of [0, 3, 7]) await p.locator(".cell.seat").nth(i).locator(".lockBtn").click();
    const fermi = [0, 3, 7].map((i) => prima[i]).filter(Boolean);
    await ricarica(p);
    assert.equal(await p.locator(".cell.locked").count(), 3);
    for (let i = 0; i < 5; i++) {
      await genera(p);
      const ora = await posti(p);
      for (const s of fermi) assert.equal(ora.indexOf(s), prima.indexOf(s));
      await valida(p);
    }
    await p.fill("#postiBloccati", `${fermi[0]}:19`);
    await p.click("#btnGenerate");
    assert.match(dialoghi.pop() || "", /è bloccato al posto 1, ma i suoi vincoli/);
    await p.fill("#postiBloccati", "");
    await p.click("#btnSbloccaTutti");
    assert.equal(await p.locator(".cell.locked").count(), 0);
  },
  "le classi restano separate": async (p, dialoghi, risposte) => {
    await genera(p);
    const prima = await posti(p);
    await p.click("#btnUsata");
    risposte.push("2B");
    await p.click("#btnNuovaClasse");
    assert.equal(await p.inputValue("#lista"), "");
    assert.equal(await p.locator(".cell.seat").count(), 0);
    assert.equal(await p.locator(".archivioVoce").count(), 0);
    await p.fill("#lista", "1\tAda\n2\tUgo");
    await genera(p);
    await ricarica(p);
    assert.equal(await p.locator("#classeSelect option:checked").textContent(), "2B");
    assert.equal(await p.inputValue("#nStudents"), "2");
    await p.selectOption("#classeSelect", { label: "Classe 1" });
    assert.deepEqual(await posti(p), prima);
    assert.equal(await p.locator(".archivioVoce").count(), 1);
    await valida(p);
    risposte.push("1A");
    await p.click("#btnRinominaClasse");
    assert.deepEqual(await p.locator("#classeSelect option").allTextContents(), ["1A", "2B"]);
    risposte.push("");
    await p.click("#btnEliminaClasse");
    assert.equal(await p.inputValue("#lista"), "1\tAda\n2\tUgo");
    assert.ok(await p.isDisabled("#btnEliminaClasse"));
  },
  "la sessione della 1.3 viene recuperata": async (p) => {
    await p.evaluate(() => localStorage.setItem("PostiClasse_autosave_v1", JSON.stringify({
      nStudents: "2", lista: "1\tAda\n2\tUgo", layout: "111", vicinanze: "1:2",
      optNames: true, optRows: true, optCorridor: false, posti: [0, 2, 1], postiLayout: "111",
    })));
    await p.reload();
    assert.deepEqual(await posti(p), [0, 2, 1]);
    await valida(p);
    await ricarica(p);
    assert.deepEqual(await posti(p), [0, 2, 1]);
  },
  "importare crea una nuova classe con disposizioni usate e blocchi": async (p) => {
    await genera(p);
    await p.click("#btnUsata");
    await p.locator(".lockBtn").first().click();
    await p.selectOption("#optCattedra", "basso");
    const prima = await posti(p);
    const [download] = await Promise.all([p.waitForEvent("download"), p.click("#btnExport")]);
    assert.match(download.suggestedFilename(), /^disposizione_Classe-1_\d{8}_\d{4}\.txt$/);
    await p.setInputFiles("#fileImport", await download.path());
    await p.waitForFunction(() => classe.nome === "Classe 1 (2)");
    assert.deepEqual(await posti(p), prima);
    assert.equal(await p.locator(".archivioVoce").count(), 1);
    assert.equal(await p.locator(".cell.locked").count(), 1);
    assert.equal(await p.inputValue("#optCattedra"), "basso");
    assert.equal(await p.locator("#classeSelect option").count(), 2);
  },
  "importa i file delle versioni precedenti": async (p) => {
    await p.setInputFiles("#fileImport", path.join(__dirname, "..", "export", "disposizione_classe_20260427_2013.txt"));
    await p.waitForFunction(() => state.posti);
    assert.deepEqual((await posti(p)).slice(0, 5), [12, 2, 4, 11, 17]);
    await valida(p);
  },
  "la cattedra segue l'opzione anche in stampa": async (p) => {
    await genera(p);
    await p.emulateMedia({ media: "print" });
    const sopra = () => p.evaluate(() =>
      $("cattedra").getBoundingClientRect().top < $("classGrid").getBoundingClientRect().top);
    assert.ok(await p.isVisible("#cattedra"));
    assert.equal(await sopra(), true);
    assert.equal(await p.locator(".lockBtn").first().isVisible(), false);
    assert.equal(await p.isVisible("#archivio"), false);
    await p.emulateMedia({ media: "screen" });
    await p.selectOption("#optCattedra", "basso");
    assert.equal(await sopra(), false);
    await p.selectOption("#optCattedra", "no");
    assert.equal(await p.isVisible("#cattedra"), false);
  },
};

(async () => {
  const browser = await chromium.launch();
  const esiti = await Promise.all(Object.entries(tests).map(async ([nome, fn]) => {
    const ctx = await browser.newContext();
    await ctx.route(/^https?:/, (r) => r.abort()); // nessun controllo aggiornamenti
    const p = await ctx.newPage();
    const dialoghi = [], errori = [];
    // risposte: cosa rispondere ai prossimi confirm/prompt; gli altri dialoghi sono imprevisti
    const risposte = [];
    p.on("dialog", (d) => {
      if (risposte.length) return d.accept(risposte.shift());
      dialoghi.push(d.message());
      d.dismiss();
    });
    p.on("pageerror", (e) => errori.push(e.message));
    try {
      await p.goto(pathToFileURL(path.resolve(FILE)).href);
      await fn(p, dialoghi, risposte);
      assert.deepEqual(errori, []);
      assert.deepEqual(dialoghi, []);
      console.log("ok   ", nome);
      return true;
    } catch (e) {
      console.log("ERRORE", nome, "\n   ", e.message);
      return false;
    } finally {
      await ctx.close();
    }
  }));
  await browser.close();
  const falliti = esiti.filter((x) => !x).length;
  console.log(`${esiti.length - falliti}/${esiti.length} test superati`);
  process.exitCode = falliti ? 1 : 0;
})();
