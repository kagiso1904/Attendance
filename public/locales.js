(() => {
  const languages = {
    en: "English",
    zu: "isiZulu",
    xh: "isiXhosa",
    st: "Sesotho",
    af: "Afrikaans",
  };
  const labels = new Map(
    `Sign in|Ngena|Ngena|Kena|Meld aan
University email|I-imeyili yasenyuvesi|I-imeyili yaseyunivesithi|Imeile ea univesithi|Universiteitse-pos
Password|Iphasiwedi|Igama lokugqitha|Phasewete|Wagwoord
Show|Veza|Bonisa|Bontša|Wys
Hide|Fihla|Fihla|Pata|Verberg
Sign out|Phuma|Phuma|Tsoa|Meld af
Overview|Isifinyezo|Isishwankathelo|Kakaretso|Oorsig
Attendance|Ukuba khona|Ukubakho|Boteng|Bywoning
Timetable|Uhlelo lwezikhathi|Ithayimthebhile|Lenaneo la nako|Rooster
Requests|Izicelo|Izicelo|Likopo|Versoeke
Inbox|Imilayezo|Imiyalezo|Melaetsa|Inkassie
Student services|Izinsiza zabafundi|Iinkonzo zabafundi|Litšebeletso tsa baithuti|Studentedienste
Insights|Ukuhlaziya|Uhlalutyo|Tlhahlobo|Ontleding
Support|Usizo|Uncedo|Thuso|Hulp
Reports|Imibiko|Iingxelo|Litlaleho|Verslae
University|Inyuvesi|Iyunivesithi|Univesithi|Universiteit
Directory|Uhlu lwabasebenzisi|Uluhlu lwabasebenzisi|Lenane la basebelisi|Gebruikerslys
Connections|Ukuxhumana|Uqhagamshelwano|Likhokahano|Koppelings
Audit|Ukuhlola|Uphicotho|Tlhahlobo ea libuka|Oudit
Privacy|Ubumfihlo|Ubumfihlo|Lekunutu|Privaatheid
Settings|Izilungiselelo|Iisetingi|Litlhophiso|Instellings
Refresh|Vuselela|Hlaziya|Nchafatsa|Verfris
Academic term|Ithemu|Ikota|Kotara|Kwartaal
Attendance code|Ikhodi yokuba khona|Ikhowudi yokubakho|Khoutu ea boteng|Bywoningskode
Submit attendance|Thumela ubukhona|Thumela ubukho|Romela boteng|Dien bywoning in
Check in to class|Bhalisa ukuba khona|Bhalisa ubukho|Ngolisa boteng|Meld by klas aan
Scan QR using camera|Skena i-QR ngekhamera|Skena i-QR ngekhamera|Skena QR ka khamera|Skandeer QR met kamera
Manual register|Irejista yezandla|Irejista yesandla|Rejistara ea letsoho|Handregister
Open session|Vula isifundo|Vula isifundo|Bula thuto|Open sessie
Save timetable|Londoloza uhlelo|Gcina ithayimthebhile|Boloka lenaneo|Stoor rooster
Mark as read|Maka njengofundiwe|Phawula njengofundiweyo|Tšoaea o baliloe|Merk as gelees
Change password|Shintsha iphasiwedi|Tshintsha igama lokugqitha|Fetola phasewete|Verander wagwoord
Date|Usuku|Umhla|Letsatsi|Datum
Module|Imojuli|Imodyuli|Mojule|Module
Status|Isimo|Imeko|Boemo|Status
Actions|Izenzo|Izenzo|Liketso|Aksies`
      .split("\n")
      .map((line) => {
        const cols = line.split("|");
        return [cols[0], cols];
      }),
  );
  const picker = document.createElement("select");
  picker.id = "locale";
  picker.setAttribute("aria-label", "Language");
  for (const [code, name] of Object.entries(languages))
    picker.add(new Option(name, code));
  document.querySelector("#identity").before(picker);
  picker.value = Object.hasOwn(languages, localStorage.edtLang)
    ? localStorage.edtLang
    : "en";
  const originals = new WeakMap();
  function translate() {
    const i = Object.keys(languages).indexOf(picker.value);
    for (const el of document.querySelectorAll(
      "button,label,th,.topline h1,.login h2,.panel h2",
    )) {
      for (const node of el.childNodes) {
        if (node.nodeType !== 3) continue;
        const source = originals.get(node) ?? node.data;
        const words = labels.get(source.trim());
        if (!words) continue;
        originals.set(node, source);
        const next = source.replace(words[0], words[i]);
        if (next !== node.data) node.data = next;
        el.lang = picker.value;
      }
    }
  }
  picker.onchange = () => {
    localStorage.edtLang = picker.value;
    translate();
  };
  new MutationObserver(() => {
    if (picker.value !== "en") translate();
  }).observe(document.body, { subtree: true, childList: true });
  translate();
})();
