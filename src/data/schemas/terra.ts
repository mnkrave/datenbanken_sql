import type { Exercise, SchemaDef } from '../../types/sql';
import { TERRA_SEED_SQL } from './terraSeed';

export const terraSchema: SchemaDef = {
  id: 'terra',
  title: 'Terra-Datenbank (Geographie-DB)',
  shortTitle: 'Terra-DB',
  sheets: 'Übungsblatt 5 (Aufg. 5) · Übungsblatt 6 (Aufg. 1 & 5)',
  summary:
    'Die originale Terra-Datenbank (terra2) aus Blatt 5 und Blatt 6 mit allen 29 Tabellen — Ländern, Kontinenten, Landesteilen, Städten, Bergen, Ebenen, Wüsten, Inseln, Gewässern (See/Fluss/Meer/Flussquelle), Flughäfen, Flügen und internationalen Organisationen.',
  explanationBullets: [
    'Tabellen mit Substantiv-Namen modellieren geographische Objekte (z. B. Land, Landesteil, Stadt, Berg, Ebene, Wueste, Insel, Organisation, Flughafen, Flug).',
    'Schlüssel und Fremdschlüssel enden auf _ID und beginnen mit dem Tabellenkürzel (alle als SMALLINT): L_ID (Land), LT_ID (Landesteil), K_ID (Kontinent), S_ID (Stadt), B_ID (Berg), E_ID (Ebene), W_ID (Wueste), I_ID (Insel), G_ID (Gewaesser), O_ID (Organisation), FH_ID (Flughafen).',
    'Ein Land besteht aus einem oder mehreren Landesteilen (Landesteil.L_ID → Land.L_ID) und hat eine Hauptstadt (Land.Hauptstadt → Stadt.S_ID).',
    'Gewaesser modelliert den Obertyp (G_ID, Name) der Generalisierung mit den Untertypen See (Tiefe, Flaeche), Fluss (Laenge) und Meer (Tiefe).',
    'Die Tabellen geo_Berg, geo_Ebene, geo_Wueste, geo_Insel und geo_Gewaesser ordnen geographische Objekte einem oder mehreren Landesteilen (LT_ID) zu.',
    'benachbart(L_ID1, L_ID2) speichert gemeinsame Landesgrenzen, muendet(G_ID, Muendung_G_ID) Flussmündungen, geht_ueber(G_ID1, G_ID2) angrenzende Meere, gehoert_LT(S_ID, LT_ID) Stadt-Landesteile und liegt_an(S_ID, G_ID) Städte an Gewässern.',
    'Organisationen haben ihren Sitz in einer Stadt (hat_Sitz_in(S_ID, O_ID)); Länder sind Mitglied über ist_Mitglied(L_ID, O_ID, Art); umfasst(L_ID, K_ID, Prozent) ordnet Länder Kontinenten zu.',
  ],
  examNotes: [
    'KRITISCHE FALLE 1: Die Tabelle benachbart ist NICHT symmetrisch! Steht (L_ID1, L_ID2) darin, fehlt die Gegenrichtung — Sie müssen immer beide Richtungen prüfen (OR oder symmetrisches UNION)!',
    'KRITISCHE FALLE 2: Kontinent.Flaeche ist in Millionen km² gespeichert, Wueste.Flaeche aber in km²! Bei Quotienten zusätzlich auf Fließkomma-Division (z. B. * 1000000.0) achten.',
    'PostgreSQL unterstützt (anders als SQLite) auch > ALL (...) und = ANY (...) sowie WITH RECURSIVE und RANK() OVER (...).',
  ],
  tables: [
    {
      name: 'Kontinent',
      description: 'Kontinente (Flaeche in Mio. km²!)',
      columns: [
        { name: 'K_ID', type: 'SMALLINT', isPk: true },
        { name: 'Name', type: 'VARCHAR(10)' },
        { name: 'Flaeche', type: 'DECIMAL(14,2)', note: 'in 1.000.000 km²' },
      ],
    },
    {
      name: 'Land',
      description: 'Staaten mit Einwohnern, Fläche (km²) und Hauptstadt',
      columns: [
        { name: 'L_ID', type: 'SMALLINT', isPk: true },
        { name: 'Name', type: 'VARCHAR(32)' },
        { name: 'Einwohner', type: 'INT', note: 'NULL möglich' },
        { name: 'Flaeche', type: 'DECIMAL(14,2)', note: 'in km²' },
        { name: 'Hauptstadt', type: 'SMALLINT', fkTarget: 'Stadt.S_ID' },
      ],
    },
    {
      name: 'umfasst',
      description: 'Zuordnung Land ↔ Kontinent (mit Flächenanteil)',
      columns: [
        { name: 'L_ID', type: 'SMALLINT', isPk: true, fkTarget: 'Land.L_ID' },
        { name: 'K_ID', type: 'SMALLINT', isPk: true, fkTarget: 'Kontinent.K_ID' },
        { name: 'Prozent', type: 'DECIMAL(14,2)' },
      ],
    },
    {
      name: 'Landesteil',
      description: 'Bundesländer, Provinzen oder Regionen eines Landes',
      columns: [
        { name: 'LT_ID', type: 'SMALLINT', isPk: true },
        { name: 'Name', type: 'VARCHAR(30)' },
        { name: 'L_ID', type: 'SMALLINT', fkTarget: 'Land.L_ID' },
      ],
    },
    {
      name: 'Stadt',
      description: 'Städte mit Koordinaten und Einwohnerzahl (kann NULL sein)',
      columns: [
        { name: 'S_ID', type: 'SMALLINT', isPk: true },
        { name: 'Name', type: 'VARCHAR(25)' },
        { name: 'Einwohner', type: 'INT', note: 'NULL möglich' },
        { name: 'Laenge', type: 'DECIMAL(14,2)' },
        { name: 'Breite', type: 'DECIMAL(14,2)' },
      ],
    },
    {
      name: 'gehoert_LT',
      description: 'Zuordnung Stadt → Landesteil',
      columns: [
        { name: 'S_ID', type: 'SMALLINT', isPk: true, fkTarget: 'Stadt.S_ID' },
        { name: 'LT_ID', type: 'SMALLINT', isPk: true, fkTarget: 'Landesteil.LT_ID' },
      ],
    },
    {
      name: 'Berg / geo_Berg',
      description: 'Berge (B_ID, Name, Gebirge, Hoehe) und Zuordnung (LT_ID, B_ID)',
      columns: [
        { name: 'B_ID', type: 'SMALLINT', isPk: true },
        { name: 'Name', type: 'VARCHAR(20)' },
        { name: 'Hoehe', type: 'DECIMAL(14,2)', note: 'in Metern' },
      ],
    },
    {
      name: 'Wueste / geo_Wueste',
      description: 'Wüsten (W_ID, Name, Flaeche in km², Wuestenart) & Zuordnung (LT_ID, W_ID)',
      columns: [
        { name: 'W_ID', type: 'SMALLINT', isPk: true },
        { name: 'Name', type: 'VARCHAR(25)' },
        { name: 'Flaeche', type: 'DECIMAL(14,2)', note: 'in km² (NULL möglich)' },
      ],
    },
    {
      name: 'Insel / geo_Insel',
      description: 'Inseln (I_ID, Name, Inselgruppe, Flaeche) und Zuordnung (LT_ID, I_ID)',
      columns: [
        { name: 'I_ID', type: 'SMALLINT', isPk: true },
        { name: 'Name', type: 'VARCHAR(25)' },
        { name: 'Flaeche', type: 'DECIMAL(14,2)' },
      ],
    },
    {
      name: 'Gewaesser / See / Fluss / Meer',
      description: 'Generalisierung Gewässer (G_ID, Name) + Untertypen + geo_Gewaesser, liegt_an, muendet, geht_ueber',
      columns: [
        { name: 'G_ID', type: 'SMALLINT', isPk: true },
        { name: 'Name', type: 'VARCHAR(25)' },
        { name: 'Tiefe / Laenge', type: 'DECIMAL(14,2)', note: 'See.Tiefe, Meer.Tiefe, Fluss.Laenge' },
      ],
    },
    {
      name: 'benachbart',
      description: 'Landesgrenzen zwischen zwei Ländern (NICHT symmetrisch!)',
      columns: [
        { name: 'L_ID1', type: 'SMALLINT', isPk: true, fkTarget: 'Land.L_ID' },
        { name: 'L_ID2', type: 'SMALLINT', isPk: true, fkTarget: 'Land.L_ID' },
      ],
    },
    {
      name: 'Organisation / hat_Sitz_in / ist_Mitglied',
      description: 'Organisationen (O_ID, Name, Abkuerzung), Sitzstadt (S_ID, O_ID) und Mitgliedsländer (L_ID, O_ID, Art)',
      columns: [
        { name: 'O_ID', type: 'SMALLINT', isPk: true },
        { name: 'Name', type: 'VARCHAR(70)' },
        { name: 'Abkuerzung', type: 'VARCHAR(20)' },
      ],
    },
    {
      name: 'Ebene / Flughafen / Flug / Flussquelle',
      description: 'Zusatztabellen der TerraDB (geo_Ebene, Flughafen(FH_ID, Code, S_ID), Flug, Flussquelle)',
      columns: [
        { name: 'E_ID / FH_ID / Flug_ID', type: 'SMALLINT', isPk: true },
      ],
    },
  ],
  seedSql: TERRA_SEED_SQL,
};

export const terraExercises: Exercise[] = [
  {
    id: 'terra-1-usa-nachbarn',
    schemaId: 'terra',
    title: 'Direkte Nachbarländer der USA',
    source: 'Übungsblatt 5 · Aufg. 5(a)',
    difficulty: 'Basis',
    topics: ['JOIN', 'Asymmetrische Relation', 'UNION / OR'],
    prompt:
      'Bestimmen Sie die Namen aller direkten Nachbarländer, die von den \'USA\' auf dem Landweg zu erreichen sind.',
    expectedColumns: ['Name'],
    orderMatters: false,
    requiresDistinct: true,
    solutionSql: `SELECT l.Name
FROM Land l, Land l2, benachbart b
WHERE l2.Name = 'USA'
  AND (
    (l.L_ID = b.L_ID1 AND b.L_ID2 = l2.L_ID)
    OR (l.L_ID = b.L_ID2 AND b.L_ID1 = l2.L_ID)
  );`,
    alternativeSolutions: [
      `SELECT l.Name FROM Land l WHERE l.L_ID IN (
        SELECT b.L_ID1 FROM benachbart b JOIN Land l2 ON b.L_ID2 = l2.L_ID WHERE l2.Name = 'USA'
        UNION
        SELECT b.L_ID2 FROM benachbart b JOIN Land l2 ON b.L_ID1 = l2.L_ID WHERE l2.Name = 'USA'
      );`,
    ],
    hints: [
      'In benachbart steht (\'CA\', \'US\'), aber (\'US\', \'MX\') — wenn Sie nur L_ID1 = \'US\' prüfen, fehlt Kanada!',
      'Prüfen Sie beide Richtungen mittels OR oder UNION.',
    ],
    solutionExplanation:
      'Weil benachbart jede Grenze nur in einer Richtung speichert, müssen sowohl (L_ID1 = USA) als auch (L_ID2 = USA) abgefragt werden → Kanada und Mexiko.',
  },
  {
    id: 'terra-2-organisation-sitz',
    schemaId: 'terra',
    title: 'Sitz-Stadt und Land jeder Organisation',
    source: 'Übungsblatt 5 · Aufg. 5(b)',
    difficulty: 'Basis',
    topics: ['5-Wege-JOIN'],
    prompt:
      'Geben Sie für jede Organisation deren Namen, die Stadt und das Land (in dieser Reihenfolge) an, in dem die Organisation ihren Sitz hat. Organisationen ohne Sitz sollen nicht auftauchen.',
    expectedColumns: ['Organisation', 'Stadt', 'Land'],
    orderMatters: false,
    solutionSql: `SELECT o.Name, s.Name, l.Name
FROM Organisation o
JOIN hat_Sitz_in h ON o.O_ID = h.O_ID
JOIN Stadt s ON h.S_ID = s.S_ID
JOIN gehoert_LT glt ON s.S_ID = glt.S_ID
JOIN Landesteil lt ON glt.LT_ID = lt.LT_ID
JOIN Land l ON lt.L_ID = l.L_ID;`,
    hints: [
      'Folgen Sie dem Pfad im Schema-Graphen: Organisation → hat_Sitz_in → Stadt → gehoert_LT → Landesteil → Land.',
      'Durch INNER JOINs entfallen Organisationen ohne Sitz (wie SOLO) automatisch.',
    ],
    solutionExplanation:
      'Übt den typischen Pfad-Join durch das Terra-Schema über die Zuordnungstabelle gehoert_LT und Landesteil.',
  },
  {
    id: 'terra-3-berge-pro-land',
    schemaId: 'terra',
    title: 'Anzahl der Berge und höchster Berg pro Land',
    source: 'Übungsblatt 5 · Aufg. 5(c)',
    difficulty: 'Mittel',
    topics: ['JOIN', 'GROUP BY', 'COUNT', 'MAX', 'ORDER BY'],
    prompt:
      'Geben Sie für jedes Land (mit mindestens einem Berg) dessen Namen, die Anzahl der Berge sowie die Höhe des höchsten Berges (in dieser Reihenfolge) aus. Sortieren Sie absteigend nach der Höhe des höchsten Berges.',
    expectedColumns: ['Name', 'AnzahlBerge', 'HoechsterBerg'],
    orderMatters: true,
    orderColumns: [{ index: 2, dir: 'desc' }],
    solutionSql: `SELECT l.Name, COUNT(*) AS AnzahlBerge, MAX(b.Hoehe) AS HoechsterBerg
FROM Land l
JOIN Landesteil lt ON lt.L_ID = l.L_ID
JOIN geo_Berg gb ON gb.LT_ID = lt.LT_ID
JOIN Berg b ON b.B_ID = gb.B_ID
GROUP BY l.L_ID, l.Name
ORDER BY HoechsterBerg DESC;`,
    hints: [
      'Verbinden Sie Land → Landesteil → geo_Berg → Berg.',
      'Gruppieren Sie nach Land und sortieren Sie mit ORDER BY MAX(b.Hoehe) DESC.',
    ],
    solutionExplanation:
      'Volksrepublik China führt mit dem Mount Everest (8848 m), gefolgt von Frankreich (Mont Blanc) und der Schweiz (Dufourspitze, 2 Berge).',
  },
  {
    id: 'terra-4-hauptstaedte-fluss',
    schemaId: 'terra',
    title: 'Hauptstädte an einem Fluss',
    source: 'Übungsblatt 5 · Aufg. 5(d)',
    difficulty: 'Mittel',
    topics: ['Generalisierung', 'JOIN', 'ORDER BY'],
    prompt:
      'Welche Hauptstädte liegen an einem Fluss? Geben Sie den Namen des Flusses sowie den Namen der Hauptstadt (in dieser Reihenfolge) an. Sortieren Sie alphabetisch aufsteigend nach Flussname und Stadtname.',
    expectedColumns: ['Fluss', 'Hauptstadt'],
    orderMatters: true,
    solutionSql: `SELECT g.Name, s.Name
FROM Fluss f
JOIN Gewaesser g ON f.G_ID = g.G_ID
JOIN liegt_an la ON g.G_ID = la.G_ID
JOIN Stadt s ON la.S_ID = s.S_ID
JOIN Land l ON s.S_ID = l.Hauptstadt
ORDER BY g.Name ASC, s.Name ASC;`,
    hints: [
      'Der Name eines Flusses steht im Obertyp Gewaesser, während die Tabelle Fluss filtert, dass es sich tatsächlich um einen Fluss handelt!',
      'Eine Stadt ist Hauptstadt genau dann, wenn s.S_ID = l.Hauptstadt gilt.',
    ],
    solutionExplanation:
      'Zeigt den Umgang mit Generalisierung im relationalen Schema: Join über G_ID zwischen Fluss (Untertyp) und Gewaesser (Obertyp). Liefert u. a. Donau (Budapest), Moldau (Prag), Niger (Bamako) und Spree (Berlin).',
  },
  {
    id: 'terra-5-laender-ohne-wuesten',
    schemaId: 'terra',
    title: 'Länder ohne Wüsten',
    source: 'Übungsblatt 5 · Aufg. 5(e)',
    difficulty: 'Mittel',
    topics: ['NOT EXISTS', 'Anti-Join'],
    prompt: 'Bestimmen Sie die Namen aller Länder, in denen sich keine Wüsten befinden.',
    expectedColumns: ['Name'],
    orderMatters: false,
    requiresDistinct: true,
    solutionSql: `SELECT l.Name
FROM Land l
WHERE NOT EXISTS (
  SELECT 1
  FROM Landesteil lt
  JOIN geo_Wueste gw ON gw.LT_ID = lt.LT_ID
  WHERE lt.L_ID = l.L_ID
);`,
    hints: [
      'Wüsten hängen über geo_Wueste an Landesteil, nicht direkt an Land.',
      'Prüfen Sie per korreliertem NOT EXISTS, dass kein Landesteil des Landes in geo_Wueste vorkommt.',
    ],
    solutionExplanation: 'Länder ohne Wüsten bleiben über NOT EXISTS übrig (159 Länder in der TerraDB).',
  },
  {
    id: 'terra-6-groesste-organisation',
    schemaId: 'terra',
    title: 'Organisation mit den meisten Mitgliedstaaten',
    source: 'Übungsblatt 5 · Aufg. 5(g)',
    difficulty: 'Mittel',
    topics: ['WITH / CTE', 'GROUP BY', 'MAX'],
    prompt:
      'Bestimmen Sie den Namen und die Mitgliederzahl (in dieser Reihenfolge) der Organisation mit den meisten Mitgliedstaaten.',
    expectedColumns: ['Name', 'Mitglieder'],
    orderMatters: false,
    solutionSql: `WITH anzahlMitglieder AS (
  SELECT o.Name, COUNT(*) AS Mitglieder
  FROM Organisation o
  JOIN ist_Mitglied i ON o.O_ID = i.O_ID
  GROUP BY o.O_ID, o.Name
)
SELECT Name, Mitglieder
FROM anzahlMitglieder
WHERE Mitglieder = (SELECT MAX(Mitglieder) FROM anzahlMitglieder);`,
    hints: [
      'Berechnen Sie zunächst in einer WITH-CTE die Mitgliederzahl pro Organisation.',
      'Wählen Sie anschließend die Zeile(n), deren Mitgliederzahl gleich dem Maximum der CTE ist (besser als LIMIT 1, da Gleichstände sauber erfasst werden!).',
    ],
    solutionExplanation:
      'Eine CTE mit anschließender MAX-Abfrage behandelt auch Gleichstände korrekt (im Gegensatz zu bloßem ORDER BY ... LIMIT 1).',
  },
  {
    id: 'terra-7-inselstaaten',
    schemaId: 'terra',
    title: 'Inselstaaten und Anzahl ihrer Inseln',
    source: 'Übungsblatt 5 · Aufg. 5(h)',
    difficulty: 'Klausurniveau',
    topics: ['NOT EXISTS', 'COUNT(DISTINCT)', 'Asymmetrie'],
    prompt:
      'Geben Sie die Namen aller Inselstaaten und die Anzahl der Inseln (in dieser Reihenfolge) aus, aus denen diese Staaten jeweils bestehen (nur Staaten mit mindestens einer Insel in geo_Insel). Hinweis: Inselstaaten grenzen an kein anderes Land. Sortieren Sie alphabetisch nach Landesname.',
    expectedColumns: ['Name', 'AnzahlInseln'],
    orderMatters: true,
    solutionSql: `SELECT l.Name, COUNT(DISTINCT g.I_ID) AS AnzahlInseln
FROM Land l
JOIN Landesteil lt ON l.L_ID = lt.L_ID
JOIN geo_Insel g ON lt.LT_ID = g.LT_ID
WHERE NOT EXISTS (
  SELECT *
  FROM benachbart b
  WHERE b.L_ID1 = l.L_ID OR b.L_ID2 = l.L_ID
)
GROUP BY l.L_ID, l.Name
ORDER BY l.Name ASC;`,
    hints: [
      'Ein Land ist ein Inselstaat, wenn seine L_ID weder in benachbart.L_ID1 noch in benachbart.L_ID2 vorkommt!',
      'Zählen Sie Inseln über geo_Insel mit COUNT(DISTINCT g.I_ID), falls eine Insel sich über mehrere Landesteile erstreckt.',
    ],
    solutionExplanation:
      'Australien, Island, Japan u. v. a. (insgesamt 38 Inselstaaten mit erfassten Inseln) grenzen in benachbart an kein anderes Land.',
  },
  {
    id: 'terra-8-rangliste-europa',
    schemaId: 'terra',
    title: 'Flächen-Rangliste Europas',
    source: 'Übungsblatt 5 · Aufg. 5(i)',
    difficulty: 'Mittel',
    topics: ['Window Function', 'RANK() OVER', 'JOIN'],
    prompt:
      'Erstellen Sie eine Rangliste der Länder in \'Europa\' absteigend nach ihrer Fläche (größtes Land hat Rang 1). Geben Sie Name und Rang (in dieser Reihenfolge) aufsteigend sortiert nach Rang aus.',
    expectedColumns: ['Name', 'Rang'],
    orderMatters: true,
    orderColumns: [{ index: 1, dir: 'asc' }],
    solutionSql: `SELECT l.Name, RANK() OVER (ORDER BY l.Flaeche DESC) AS Rang
FROM Land l
JOIN umfasst u ON l.L_ID = u.L_ID
JOIN Kontinent k ON u.K_ID = k.K_ID
WHERE k.Name = 'Europa'
ORDER BY Rang ASC;`,
    hints: [
      'Verbinden Sie Land → umfasst → Kontinent und filtern Sie auf k.Name = \'Europa\'.',
      'Nutzen Sie die Window Function RANK() OVER (ORDER BY l.Flaeche DESC) (oder alternativ den Self-Join mit COUNT(*) aus Blatt 5 Lsg.).',
    ],
    solutionExplanation:
      'RANK() OVER (ORDER BY l.Flaeche DESC) erzeugt direkt die Rangliste der 35 europäischen Länder mit Sowjetunion (1), Tuerkei (2), Frankreich (3), Spanien (4) usw.',
  },
  {
    id: 'terra-9-wuesten-gross',
    schemaId: 'terra',
    title: 'Wüsten mit „Gross“ im Namen',
    source: 'Übungsblatt 6 · Aufg. 5(a)',
    difficulty: 'Basis',
    topics: ['LIKE', 'ORDER BY'],
    prompt:
      'Bestimmen Sie die Namen aller Wüsten, die an irgendeiner Stelle den Teilstring \'Gross\' enthalten. Sortieren Sie alphabetisch absteigend.',
    expectedColumns: ['Name'],
    orderMatters: true,
    solutionSql: `SELECT Name
FROM Wueste
WHERE Name LIKE '%Gross%'
ORDER BY Name DESC;`,
    hints: ['Verwenden Sie den LIKE-Operator mit dem Platzhalter % vor und nach Gross.'],
    solutionExplanation: 'LIKE \'%Gross%\' findet 5 Wüsten (u. a. Grosse Sandwueste, Grosse Victoriawueste, Westl./Oestl. Grosser Erg).',
  },
  {
    id: 'terra-10-flache-meere-tiefe-seen',
    schemaId: 'terra',
    title: 'Flache Meere (< 200 m) vs. tiefere Seen',
    source: 'Übungsblatt 6 · Aufg. 5(e)',
    difficulty: 'Mittel',
    topics: ['Theta-Join', 'Generalisierung', 'GROUP BY'],
    prompt:
      'Geben Sie die Namen aller Meere aus, die weniger als 200 Meter tief sind, sowie für jedes dieser Meere die Anzahl der Seen, die tiefer sind als das Meer (in dieser Reihenfolge). Sortieren Sie absteigend nach Anzahl und bei Gleichstand aufsteigend nach Meername.',
    expectedColumns: ['Name', 'Anzahl'],
    orderMatters: true,
    solutionSql: `SELECT g.Name, COUNT(DISTINCT s.G_ID) AS Anzahl
FROM Meer m
JOIN Gewaesser g ON m.G_ID = g.G_ID
JOIN See s ON s.Tiefe > m.Tiefe
WHERE m.Tiefe < 200
GROUP BY g.G_ID, g.Name
ORDER BY Anzahl DESC, g.Name ASC;`,
    hints: [
      'Verbinden Sie Meer mit Gewaesser (für den Namen) und mit See über die Nicht-Gleichheitsbedingung s.Tiefe > m.Tiefe.',
      'Gruppieren Sie nach dem Meer und zählen Sie COUNT(DISTINCT s.G_ID).',
    ],
    solutionExplanation:
      'Die 4 Meere unter 200 m (Asowsches Meer, Tschuktschensee, Persischer Golf, Nordsee) werden jeweils mit allen Seen verglichen, die tiefer als das Meer sind.',
  },
  {
    id: 'terra-11-staedte-groesser-china',
    schemaId: 'terra',
    title: 'Städte größer als alle Städte in China',
    source: 'Übungsblatt 6 · Aufg. 5(f)',
    difficulty: 'Klausurniveau',
    topics: ['> ALL', 'NULL-Semantik / 3VL', 'WITH / CTE'],
    prompt:
      'Finden Sie die Namen aller Städte, die mehr Einwohner haben als alle Städte in der \'Volksrepublik China\'. Berücksichtigen Sie nur Städte, für die eine Einwohnerzahl bekannt ist.',
    expectedColumns: ['Name'],
    orderMatters: false,
    requiresDistinct: true,
    solutionSql: `SELECT DISTINCT s.Name
FROM Stadt s
WHERE s.Einwohner IS NOT NULL
  AND s.Einwohner > ALL (
    SELECT s2.Einwohner
    FROM Stadt s2
    JOIN gehoert_LT glt ON s2.S_ID = glt.S_ID
    JOIN Landesteil lt ON glt.LT_ID = lt.LT_ID
    JOIN Land l ON lt.L_ID = l.L_ID
    WHERE l.Name = 'Volksrepublik China'
      AND s2.Einwohner IS NOT NULL
  );`,
    alternativeSolutions: [
      `SELECT DISTINCT s.Name FROM Stadt s WHERE s.Einwohner > (
        SELECT MAX(s2.Einwohner)
        FROM Stadt s2 JOIN gehoert_LT glt ON s2.S_ID = glt.S_ID
        JOIN Landesteil lt ON glt.LT_ID = lt.LT_ID
        JOIN Land l ON lt.L_ID = l.L_ID
        WHERE l.Name = 'Volksrepublik China'
      );`,
    ],
    hints: [
      'In PostgreSQL funktioniert das Standard-SQL-Konstrukt > ALL (SELECT ...) direkt!',
      'Klausurfalle NULL: Wenn in der Unterabfrage ein NULL-Wert steckt, liefert x > ALL (...) unknown (also falsch)! Filtern Sie daher s2.Einwohner IS NOT NULL.',
    ],
    solutionExplanation:
      'Im Original-Datensatz hat nur Mexico City mehr Einwohner als alle chinesischen Städte (inkl. Shanghai).',
  },
  {
    id: 'terra-12-landesteile-alles',
    schemaId: 'terra',
    title: 'Landesteile mit Wüste, Insel und Gewässer',
    source: 'Übungsblatt 6 · Aufg. 5(g)',
    difficulty: 'Mittel',
    topics: ['= ANY', 'IN', 'EXISTS'],
    prompt:
      'Finden Sie die Namen aller Landesteile, die an mindestens einer Wüste, mindestens einer Insel und mindestens einem Gewässer liegen. Sortieren Sie alphabetisch aufsteigend.',
    expectedColumns: ['Name'],
    orderMatters: true,
    solutionSql: `SELECT Name
FROM Landesteil
WHERE LT_ID = ANY (SELECT LT_ID FROM geo_Wueste)
  AND LT_ID = ANY (SELECT LT_ID FROM geo_Insel)
  AND LT_ID = ANY (SELECT LT_ID FROM geo_Gewaesser)
ORDER BY Name ASC;`,
    alternativeSolutions: [
      `SELECT Name FROM Landesteil WHERE LT_ID IN (SELECT LT_ID FROM geo_Wueste) AND LT_ID IN (SELECT LT_ID FROM geo_Insel) AND LT_ID IN (SELECT LT_ID FROM geo_Gewaesser) ORDER BY Name ASC;`,
    ],
    hints: [
      'Prüfen Sie für LT_ID drei Bedingungen gegen geo_Wueste, geo_Insel und geo_Gewaesser (= ANY, IN oder EXISTS).',
    ],
    solutionExplanation:
      'In der TerraDB erfüllen genau zwei australische Landesteile alle drei Bedingungen: Nordterritorium und Suedaustralien.',
  },
  {
    id: 'terra-13-rekursiv-deutschland',
    schemaId: 'terra',
    title: 'Direkte & indirekte Nachbarländer Deutschlands',
    source: 'Übungsblatt 6 · Aufg. 1',
    difficulty: 'Klausurniveau',
    topics: ['WITH RECURSIVE', 'Symmetrisierung', 'Transitive Hülle'],
    prompt:
      'Bestimmen Sie die Namen aller direkten und indirekten Nachbarländer der \'Bundesrepublik Deutschland\' (ohne Deutschland selbst). Sortieren Sie alphabetisch aufsteigend.',
    expectedColumns: ['Name'],
    orderMatters: true,
    requiresDistinct: true,
    solutionSql: `WITH RECURSIVE
benachbartSymm(L_ID1, L_ID2) AS (
  SELECT L_ID1, L_ID2 FROM benachbart
  UNION
  SELECT L_ID2, L_ID1 FROM benachbart
),
erreichbar(L_ID) AS (
  SELECT b.L_ID2
  FROM benachbartSymm b
  JOIN Land l ON b.L_ID1 = l.L_ID
  WHERE l.Name = 'Bundesrepublik Deutschland'
  UNION
  SELECT b.L_ID2
  FROM erreichbar e
  JOIN benachbartSymm b ON e.L_ID = b.L_ID1
)
SELECT l.Name
FROM erreichbar e
JOIN Land l ON e.L_ID = l.L_ID
WHERE l.Name <> 'Bundesrepublik Deutschland'
ORDER BY l.Name ASC;`,
    hints: [
      'Schritt 1: Bauen Sie eine symmetrische CTE benachbartSymm mit UNION aus (L_ID1, L_ID2) und (L_ID2, L_ID1).',
      'Schritt 2: Berechnen Sie per WITH RECURSIVE ... UNION (nicht UNION ALL, wegen Zyklen im Ländergraph!) alle erreichbaren L_IDs und schließen Sie Deutschland am Ende aus.',
    ],
    solutionExplanation:
      'Genau wie auf Blatt 6 Aufg. 1: Durch UNION statt UNION ALL terminiert die Rekursion trotz Zyklen garantiert. Über die Landbrücken (Eurasien + Afrika) sind von Deutschland 131 Länder erreichbar.',
  },
  {
    id: 'terra-14-orgs-ueber-20',
    schemaId: 'terra',
    title: 'Organisationen mit mehr als 20 Mitgliedern',
    source: 'Übungsblatt 5 · Aufg. 5(f)',
    difficulty: 'Mittel',
    topics: ['GROUP BY', 'HAVING', 'COUNT', 'ORDER BY'],
    prompt:
      'Bestimmen Sie die Namen und die Mitgliederzahl (in dieser Reihenfolge) aller Organisationen, die mehr als 20 Mitglieder haben. Sortieren Sie die Ergebnisse absteigend nach der Mitgliederzahl.',
    expectedColumns: ['Name', 'Mitglieder'],
    orderMatters: true,
    orderColumns: [{ index: 1, dir: 'desc' }],
    solutionSql: `SELECT o.Name, COUNT(*) AS Mitglieder
FROM Organisation o
JOIN ist_Mitglied i ON i.O_ID = o.O_ID
GROUP BY o.O_ID, o.Name
HAVING COUNT(*) > 20
ORDER BY COUNT(*) DESC;`,
    alternativeSolutions: [
      `WITH anzahlMitglieder AS (
  SELECT o.Name, COUNT(*) AS mitglieder
  FROM Organisation o, ist_Mitglied i
  WHERE i.O_ID = o.O_ID
  GROUP BY o.O_ID, o.Name
)
SELECT Name, mitglieder
FROM anzahlMitglieder
WHERE mitglieder > 20
ORDER BY mitglieder DESC;`,
    ],
    hints: [
      'Verbinden Sie `Organisation` und `ist_Mitglied` über `O_ID` und gruppieren Sie nach der Organisation.',
      'Gruppenbedingungen wie `COUNT(*) > 20` gehören in `HAVING` (oder in eine `WITH`-CTE), niemals in `WHERE`.',
    ],
    solutionExplanation:
      'In der Terra-Datenbank überschreiten genau 5 Organisationen die Schwelle von 20 Mitgliedern (angeführt von den Vereinten Nationen mit 97 Mitgliedern).',
  },
  {
    id: 'terra-15-wuesten-australien',
    schemaId: 'terra',
    title: 'Wüsten in Australien',
    source: 'Übungsblatt 6 · Aufg. 5(b)',
    difficulty: 'Basis',
    topics: ['JOIN', 'DISTINCT'],
    prompt:
      'Bestimmen Sie die Namen aller Wüsten (ohne Duplikate), die im Land `\'Australien\'` liegen.',
    expectedColumns: ['Name'],
    orderMatters: false,
    requiresDistinct: true,
    solutionSql: `SELECT DISTINCT w.Name
FROM Wueste w
JOIN geo_Wueste gw ON w.W_ID = gw.W_ID
JOIN Landesteil lt ON gw.LT_ID = lt.LT_ID
JOIN Land l ON lt.L_ID = l.L_ID
WHERE l.Name = 'Australien';`,
    hints: [
      'Verbinden Sie `Wueste` → `geo_Wueste` → `Landesteil` → `Land` und filtern Sie auf `l.Name = \'Australien\'`.',
      'Nutzen Sie `SELECT DISTINCT`, da eine Wüste an mehrere Landesteile eines Landes grenzen kann.',
    ],
    solutionExplanation:
      'Liefert die 5 australischen Wüsten: Gibsonwueste, Grosse Sandwueste, Grosse Victoriawueste, Nullarbor-Wueste und Simpsonwueste.',
  },
  {
    id: 'terra-16-noerdlichste-stadt',
    schemaId: 'terra',
    title: 'Nördlichste Stadt der Datenbank',
    source: 'Übungsblatt 6 · Aufg. 5(c)',
    difficulty: 'Basis',
    topics: ['Unterabfrage', 'MAX'],
    prompt:
      'Welche ist die nördlichste Stadt? Geben Sie den Namen der Stadt aus, die die größte geographische `Breite` hat.',
    expectedColumns: ['Name'],
    orderMatters: false,
    solutionSql: `SELECT s.Name
FROM Stadt s
WHERE s.Breite = (SELECT MAX(Breite) FROM Stadt);`,
    alternativeSolutions: [
      `SELECT Name FROM Stadt WHERE Breite >= ALL (SELECT Breite FROM Stadt WHERE Breite IS NOT NULL);`,
    ],
    hints: [
      'Vergleichen Sie `s.Breite` mit `(SELECT MAX(Breite) FROM Stadt)` statt `ORDER BY ... LIMIT 1` zu raten (so werden Gleichstände korrekt behandelt).',
    ],
    solutionExplanation:
      'Vadsoe (Norwegen, 70° Nord) hat in der TerraDB die größte geographische Breite.',
  },
  {
    id: 'terra-17-wuestenanteil-kontinent',
    schemaId: 'terra',
    title: 'Wüstenflächen-Anteil je Kontinent',
    source: 'Übungsblatt 6 · Aufg. 5(d)',
    difficulty: 'Klausurniveau',
    topics: ['WITH / CTE', 'SUM', 'DISTINCT', 'Gleitkomma-Division'],
    prompt:
      'Bestimmen Sie für jeden Kontinent (mit mindestens einer flächenmäßig erfassten Wüste) den Flächenanteil von Wüsten an der Kontinentfläche. Gehen Sie davon aus, dass Länder bzw. Wüsten vollständig zu einem Kontinent gehören (`umfasst.Prozent` ignorieren). Geben Sie `Name` des Kontinents und `Anteil` (in dieser Reihenfolge) absteigend sortiert nach `Anteil` aus.',
    expectedColumns: ['Name', 'Anteil'],
    orderMatters: true,
    orderColumns: [{ index: 1, dir: 'desc' }],
    solutionSql: `WITH
Wueste2Kontinent AS (
  SELECT DISTINCT gw.W_ID, u.K_ID
  FROM umfasst u
  JOIN Landesteil lt ON u.L_ID = lt.L_ID
  JOIN geo_Wueste gw ON gw.LT_ID = lt.LT_ID
),
Kontinent2Wuestenflaeche(K_ID, Flaeche) AS (
  SELECT wk.K_ID, SUM(w.Flaeche)
  FROM Wueste w
  JOIN Wueste2Kontinent wk ON wk.W_ID = w.W_ID
  GROUP BY wk.K_ID
  HAVING SUM(w.Flaeche) > 0
)
SELECT k.Name, w.Flaeche / (k.Flaeche * 1000000.0) AS Anteil
FROM Kontinent k
JOIN Kontinent2Wuestenflaeche w ON w.K_ID = k.K_ID
WHERE k.Flaeche > 0
ORDER BY Anteil DESC;`,
    hints: [
      'Deduplizieren Sie zunächst `(W_ID, K_ID)` in einer CTE, damit eine Wüste, die in mehreren Landesteilen liegt, nicht doppelt summiert wird.',
      'Rechnen Sie `k.Flaeche * 1000000.0` (mit `.0`, um Integer-Division in SQL zu verhindern!). Kontinente ohne bekannte Wüstenfläche (HAVING `SUM(w.Flaeche) > 0`) fallen heraus.',
    ],
    solutionExplanation:
      'Genau die Einheiten- und Float-Divisions-Falle aus Blatt 6 Lsg.: Europa (~6,07 %) liegt vor Afrika (~3,60 %), Asien (~1,99 %) und Amerika (~0,25 %).',
  },
  {
    id: 'terra-18-hauptstaedte-org-verhaeltnis',
    schemaId: 'terra',
    title: 'Hauptstädte: Mitgliedschaften <= 2 * Sitz-Organisationen',
    source: 'Übungsblatt 6 · Aufg. 5(h)',
    difficulty: 'Klausurniveau',
    topics: ['WITH / CTE', 'GROUP BY', 'COUNT'],
    prompt:
      'Geben Sie die Namen aller Hauptstädte (die Sitz mindestens einer Organisation sind) an, deren zugehöriges Land höchstens in zweimal so vielen Organisationen Mitglied ist, wie die Hauptstadt Sitz einer Organisation ist (`locount <= 2 * socount`).',
    expectedColumns: ['Name'],
    orderMatters: false,
    requiresDistinct: true,
    solutionSql: `WITH
StadtOrganisation AS (
  SELECT s.S_ID, COUNT(o.O_ID) AS socount
  FROM Stadt s
  JOIN hat_Sitz_in hsi ON s.S_ID = hsi.S_ID
  JOIN Organisation o ON hsi.O_ID = o.O_ID
  JOIN Land l ON l.Hauptstadt = s.S_ID
  GROUP BY s.S_ID
),
LandMitglied AS (
  SELECT l.L_ID, COUNT(o.O_ID) AS locount
  FROM Land l
  JOIN ist_Mitglied m ON l.L_ID = m.L_ID
  JOIN Organisation o ON m.O_ID = o.O_ID
  GROUP BY l.L_ID
)
SELECT s.Name
FROM LandMitglied lm
JOIN Land l ON lm.L_ID = l.L_ID
JOIN StadtOrganisation so ON l.Hauptstadt = so.S_ID
JOIN Stadt s ON s.S_ID = so.S_ID
WHERE lm.locount <= 2 * so.socount;`,
    hints: [
      'Berechnen Sie in zwei CTEs getrennt: (1) `socount` = Anzahl Organisationen mit Sitz in der Hauptstadt und (2) `locount` = Anzahl Organisationen, in denen das Land Mitglied ist.',
      'Verbinden Sie beide CTEs über `Land.Hauptstadt = Stadt.S_ID` und prüfen Sie `locount <= 2 * socount`.',
    ],
    solutionExplanation:
      'Im Original-Datensatz erfüllen genau zwei Hauptstädte die Bedingung: Addis Abeba (Äthiopien) und London (Großbritannien).',
  },
  {
    id: 'terra-19-top5-wuesten',
    schemaId: 'terra',
    title: 'Top-5 der größten Wüsten mit Rang',
    source: 'Übungsblatt 6 · Aufg. 5(i)',
    difficulty: 'Mittel',
    topics: ['Window Function', 'RANK() OVER', 'NULL-Filter'],
    prompt:
      'Erstellen Sie eine Liste der fünf größten Wüsten (kleinster Rang = 1 für die größte Fläche). Geben Sie nur `Name` und `Rang` (in dieser Reihenfolge, ohne Fläche) aufsteigend sortiert nach `Rang` aus. Wüsten ohne Flächenangabe sollen ausgeschlossen werden.',
    expectedColumns: ['Name', 'Rang'],
    orderMatters: true,
    orderColumns: [{ index: 1, dir: 'asc' }],
    solutionSql: `SELECT t.Name, t.Rang
FROM (
  SELECT Name, RANK() OVER (ORDER BY Flaeche DESC) AS Rang
  FROM Wueste
  WHERE Flaeche > 0
) AS t
WHERE t.Rang <= 5
ORDER BY t.Rang ASC;`,
    alternativeSolutions: [
      `SELECT w1.Name, COUNT(*) AS Rang
FROM Wueste w1
JOIN Wueste w2 ON (w1.Flaeche < w2.Flaeche OR w1.W_ID = w2.W_ID)
WHERE w1.Flaeche > 0
  AND w2.Flaeche > 0
GROUP BY w1.W_ID, w1.Name
HAVING COUNT(*) <= 5
ORDER BY Rang ASC;`,
    ],
    hints: [
      'Achten Sie darauf, `Flaeche IS NOT NULL` (bzw. `Flaeche > 0`) zu filtern — sonst landet `Sinai-Wueste` (`NULL`) bei `ORDER BY Flaeche DESC` in PostgreSQL ganz oben (`NULLS FIRST`)!',
      'Berechnen Sie `RANK() OVER (ORDER BY Flaeche DESC)` in einer Unterabfrage und filtern Sie außen auf `Rang <= 5` (oder nutzen Sie den Self-Join mit `COUNT(*)` aus der Blatt-6-Lösung).',
    ],
    solutionExplanation:
      'WICHTIGE PostgreSQL-Falle: Bei `ORDER BY Flaeche DESC` stehen `NULL`-Werte standardmäßig ZUERST! Erst `WHERE Flaeche IS NOT NULL` (oder `> 0`) liefert die Top 5 (Kysylkum & Karakum geteilt auf Rang 1, danach Libysche Wueste, Taklamakan, Rub al-Chali).',
  },
  {
    id: 'terra-custom-1-interkontinentale-laender',
    schemaId: 'terra',
    title: 'Länder auf mehreren Kontinenten',
    source: 'Klausurtraining',
    difficulty: 'Basis',
    topics: ['JOIN', 'GROUP BY', 'HAVING', 'COUNT'],
    prompt:
      'Welche Länder liegen auf mehr als einem Kontinent? Geben Sie den Landesnamen und die Anzahl der Kontinente (`AnzahlKontinente`), auf denen das Land liegt, alphabetisch aufsteigend nach Landesnamen aus.',
    expectedColumns: ['Name', 'AnzahlKontinente'],
    orderMatters: true,
    solutionSql: `SELECT l.Name, COUNT(*) AS AnzahlKontinente
FROM Land l
JOIN umfasst u ON l.L_ID = u.L_ID
GROUP BY l.L_ID, l.Name
HAVING COUNT(*) > 1
ORDER BY l.Name ASC;`,
    hints: [
      'Verbinden Sie `Land` mit `umfasst` über `L_ID`.',
      'Gruppieren Sie nach Land (`l.L_ID, l.Name`) und filtern Sie mit `HAVING COUNT(*) > 1`.',
    ],
    solutionExplanation:
      'Da `(L_ID, K_ID)` Primärschlüssel von `umfasst` ist, zählt `COUNT(*)` je Land direkt die Kontinente → Aegypten (2), Sowjetunion (2) und Tuerkei (2).',
  },
  {
    id: 'terra-custom-2-staedte-mehrere-flughaefen',
    schemaId: 'terra',
    title: 'Städte mit mehreren Flughäfen',
    source: 'Klausurtraining',
    difficulty: 'Basis',
    topics: ['JOIN', 'GROUP BY', 'HAVING', 'COUNT'],
    prompt:
      'Welche Städte besitzen in der Terra-Datenbank mehr als einen Flughafen? Geben Sie den Stadtnamen und die Anzahl der Flughäfen (`AnzahlFlughaefen`) alphabetisch aufsteigend nach Stadtname aus.',
    expectedColumns: ['Name', 'AnzahlFlughaefen'],
    orderMatters: true,
    solutionSql: `SELECT s.Name, COUNT(f.FH_ID) AS AnzahlFlughaefen
FROM Stadt s
JOIN Flughafen f ON s.S_ID = f.S_ID
GROUP BY s.S_ID, s.Name
HAVING COUNT(f.FH_ID) > 1
ORDER BY s.Name ASC;`,
    hints: [
      'Verknüpfen Sie `Stadt` mit `Flughafen` über `S_ID`.',
      'Nach dem Gruppieren (`GROUP BY s.S_ID, s.Name`) filtert `HAVING COUNT(*) > 1` die Großstädte mit mehreren Flughäfen.',
    ],
    solutionExplanation:
      'Im Terra-Datensatz haben genau zwei Städte mehr als einen Flughafen: London (LGW, LHR) und New York (JFK, LGA).',
  },
  {
    id: 'terra-custom-3-direktfluege-ab-fra',
    schemaId: 'terra',
    title: 'Direktflüge ab Flughafen FRA',
    source: 'Klausurtraining',
    difficulty: 'Basis',
    topics: ['Self-Join', 'Multi-JOIN', 'ORDER BY'],
    prompt:
      'Geben Sie alle Direktflüge aus, die am Flughafen mit Code `\'FRA\'` starten. Ausgabe: `FlugNr`, Ziel-Flughafencode (`ZielCode`), Name der Zielstadt (`ZielStadt`) und `Preis`, sortiert aufsteigend nach `Preis` und bei gleichem Preis nach `FlugNr`.',
    expectedColumns: ['FlugNr', 'ZielCode', 'ZielStadt', 'Preis'],
    orderMatters: true,
    solutionSql: `SELECT f.FlugNr, fh2.Code AS ZielCode, s2.Name AS ZielStadt, f.Preis
FROM Flug f
JOIN Flughafen fh1 ON f.AbflugFH_ID = fh1.FH_ID
JOIN Flughafen fh2 ON f.AnkunftFH_ID = fh2.FH_ID
JOIN Stadt s2 ON fh2.S_ID = s2.S_ID
WHERE fh1.Code = 'FRA'
ORDER BY f.Preis ASC, f.FlugNr ASC;`,
    hints: [
      'Sie müssen die Tabelle `Flughafen` zweimal mit unterschiedlichen Aliasen einbinden — einmal für `AbflugFH_ID` und einmal für `AnkunftFH_ID`.',
      'Die Zielstadt erhalten Sie über `fh2.S_ID = s2.S_ID`.',
    ],
    solutionExplanation:
      'Übt den doppelten Join derselben Lookup-Tabelle (`Flughafen fh1` und `fh2`). Ab Frankfurt starten 8 Direktflüge, beginnend mit LH0333 nach Paris (ORY, 270.00).',
  },
  {
    id: 'terra-custom-4-fluesse-in-see',
    schemaId: 'terra',
    title: 'Flüsse, die in einen See münden',
    source: 'Klausurtraining',
    difficulty: 'Mittel',
    topics: ['Generalisierung', 'Self-Join', 'ORDER BY'],
    prompt:
      'Welche Flüsse münden direkt in einen See? Geben Sie den Namen des Flusses (`Fluss`) und den Namen des Sees (`See`) alphabetisch aufsteigend nach Flussname und Seename aus.',
    expectedColumns: ['Fluss', 'See'],
    orderMatters: true,
    solutionSql: `SELECT g1.Name AS Fluss, g2.Name AS See
FROM Fluss f
JOIN muendet m ON f.G_ID = m.G_ID
JOIN See s ON m.Muendung_G_ID = s.G_ID
JOIN Gewaesser g1 ON g1.G_ID = f.G_ID
JOIN Gewaesser g2 ON g2.G_ID = s.G_ID
ORDER BY g1.Name ASC, g2.Name ASC;`,
    hints: [
      'Prüfen Sie über `Fluss` (`m.G_ID = f.G_ID`) und `See` (`m.Muendung_G_ID = s.G_ID`), dass Quelle ein Fluss und Ziel ein See ist.',
      'Da die Namen im Obertyp `Gewaesser` stehen, brauchen Sie `Gewaesser` zweimal (z. B. `g1` für den Fluss und `g2` für den See).',
    ],
    solutionExplanation:
      'Typische Generalisierungs-Abfrage auf TerraDB: `Gewaesser` wird zweimal gejoint, um sowohl den Fluss- als auch den Seenamen aufzulösen (z. B. Rhein → Bodensee, Wolga → Kaspisches Meer).',
  },
  {
    id: 'terra-custom-5-binnenlaender-europa',
    schemaId: 'terra',
    title: 'Europäische Binnenländer (ohne Meerzugang)',
    source: 'Klausurtraining',
    difficulty: 'Mittel',
    topics: ['Anti-Join', 'NOT EXISTS', 'Generalisierung'],
    prompt:
      'Geben Sie die Namen aller europäischen Länder (`Kontinent.Name = \'Europa\'`) aus, deren Landesteile an keinem `Meer` liegen (über `Landesteil` → `geo_Gewaesser` → `Meer`). Sortieren Sie alphabetisch aufsteigend nach Landesnamen.',
    expectedColumns: ['Name'],
    orderMatters: true,
    requiresDistinct: true,
    solutionSql: `SELECT l.Name
FROM Land l
JOIN umfasst u ON l.L_ID = u.L_ID
JOIN Kontinent k ON u.K_ID = k.K_ID
WHERE k.Name = 'Europa'
  AND NOT EXISTS (
    SELECT 1
    FROM Landesteil lt
    JOIN geo_Gewaesser gg ON gg.LT_ID = lt.LT_ID
    JOIN Meer m ON m.G_ID = gg.G_ID
    WHERE lt.L_ID = l.L_ID
  )
ORDER BY l.Name ASC;`,
    alternativeSolutions: [
      `SELECT l.Name
FROM Land l
JOIN umfasst u ON l.L_ID = u.L_ID
JOIN Kontinent k ON u.K_ID = k.K_ID
WHERE k.Name = 'Europa'
EXCEPT
SELECT l.Name
FROM Land l
JOIN Landesteil lt ON lt.L_ID = l.L_ID
JOIN geo_Gewaesser gg ON gg.LT_ID = lt.LT_ID
JOIN Meer m ON m.G_ID = gg.G_ID
ORDER BY Name ASC;`,
    ],
    hints: [
      'Schränken Sie zuerst über `Land` → `umfasst` → `Kontinent` auf `\'Europa\'` ein.',
      'Schließen Sie mit `NOT EXISTS` (oder `EXCEPT`) alle Länder aus, für die über `Landesteil` → `geo_Gewaesser` → `Meer` ein Meer-Eintrag existiert.',
    ],
    solutionExplanation:
      'Verbindet Kontinent-Filterung mit einem mehrstufigen Anti-Join über die Untertyp-Tabelle `Meer`. Liefert 9 europäische Binnenstaaten (u. a. Oesterreich, Schweiz, Ungarn).',
  },
  {
    id: 'terra-custom-6-guenstigster-flug-pro-ziel',
    schemaId: 'terra',
    title: 'Günstigster Flugpreis & Fluganzahl pro Zielflughafen',
    source: 'Klausurtraining',
    difficulty: 'Mittel',
    topics: ['JOIN', 'GROUP BY', 'MIN', 'COUNT', 'ORDER BY'],
    prompt:
      'Bestimmen Sie für jeden Zielflughafen (der mindestens einmal angeflogen wird) dessen `Code`, den günstigsten Preis eines ankommenden Fluges (`MinPreis`) sowie die Anzahl der ankommenden Flüge (`AnzahlFluege`). Sortieren Sie aufsteigend nach `MinPreis` und bei Gleichstand alphabetisch nach `Code`.',
    expectedColumns: ['Code', 'MinPreis', 'AnzahlFluege'],
    orderMatters: true,
    solutionSql: `SELECT fh.Code, MIN(f.Preis) AS MinPreis, COUNT(*) AS AnzahlFluege
FROM Flug f
JOIN Flughafen fh ON f.AnkunftFH_ID = fh.FH_ID
GROUP BY fh.FH_ID, fh.Code
ORDER BY MinPreis ASC, fh.Code ASC;`,
    hints: [
      'Achten Sie darauf, `Flug.AnkunftFH_ID` (nicht `AbflugFH_ID`) mit `Flughafen.FH_ID` zu verbinden.',
      'Gruppieren Sie nach `fh.FH_ID, fh.Code` und nutzen Sie `MIN(f.Preis)` sowie `COUNT(*)`.',
    ],
    solutionExplanation:
      'Liefert alle 10 angeflogenen Flughäfen mit ihrem günstigsten Ticketpreis; LHR und ORY teilen sich mit 250.00 den ersten Platz (alphabetisch nach `Code` aufgelöst).',
  },
  {
    id: 'terra-custom-7-rekursive-zufluesse-nil',
    schemaId: 'terra',
    title: 'Alle direkten und indirekten Zuflüsse des Nil',
    source: 'Klausurtraining',
    difficulty: 'Klausurniveau',
    topics: ['WITH RECURSIVE', 'Hierarchie', 'JOIN'],
    prompt:
      'Ermitteln Sie die Namen aller Gewässer (Flüsse), die direkt oder indirekt über beliebig viele Zwischenflüsse in den `\'Nil\'` münden (ohne den Nil selbst). Sortieren Sie alphabetisch aufsteigend nach Name.',
    expectedColumns: ['Name'],
    orderMatters: true,
    requiresDistinct: true,
    solutionSql: `WITH RECURSIVE Zufluss(G_ID) AS (
  SELECT m.G_ID
  FROM muendet m
  JOIN Gewaesser g ON m.Muendung_G_ID = g.G_ID
  WHERE g.Name = 'Nil'
  UNION
  SELECT m.G_ID
  FROM muendet m
  JOIN Zufluss z ON m.Muendung_G_ID = z.G_ID
)
SELECT g.Name
FROM Zufluss z
JOIN Gewaesser g ON z.G_ID = g.G_ID
ORDER BY g.Name ASC;`,
    hints: [
      'Basisfall: Alle `m.G_ID`, deren `m.Muendung_G_ID` die `G_ID` des Gewässers `\'Nil\'` ist.',
      'Rekursionsschritt: Finde weitere `m.G_ID`, die in ein bereits gefundenes Gewässer `z.G_ID` münden (`m.Muendung_G_ID = z.G_ID`). Mit `UNION` werden Duplikate und Zyklen vermieden.',
    ],
    solutionExplanation:
      'Klassische lineare Rekursion entgegen der Flussrichtung (über bis zu 3 Ebenen, z. B. über Weisser Nil und Bahr el-Gasal). Liefert insgesamt 8 direkte und indirekte Zuflüsse des Nil.',
  },
  {
    id: 'terra-custom-8-hoechster-berg-pro-kontinent',
    schemaId: 'terra',
    title: 'Höchster Berg pro Kontinent',
    source: 'Klausurtraining',
    difficulty: 'Klausurniveau',
    topics: ['Window Function', 'PARTITION BY', 'WITH / CTE', 'NULL-Filter'],
    prompt:
      'Bestimmen Sie für jeden Kontinent den höchsten Berg mit bekannter Höhe. Betrachten Sie dabei nur Länder, die zu mindestens 50 % auf dem jeweiligen Kontinent liegen (`umfasst.Prozent >= 50`). Geben Sie `Kontinent`, `Berg` und `Hoehe` absteigend nach `Hoehe` aus.',
    expectedColumns: ['Kontinent', 'Berg', 'Hoehe'],
    orderMatters: true,
    orderColumns: [{ index: 2, dir: 'desc' }],
    solutionSql: `WITH KontinentBerge AS (
  SELECT DISTINCT k.K_ID, k.Name AS Kontinent, b.B_ID, b.Name AS Berg, b.Hoehe
  FROM Kontinent k
  JOIN umfasst u ON u.K_ID = k.K_ID
  JOIN Landesteil lt ON lt.L_ID = u.L_ID
  JOIN geo_Berg gb ON gb.LT_ID = lt.LT_ID
  JOIN Berg b ON b.B_ID = gb.B_ID
  WHERE u.Prozent >= 50
    AND b.Hoehe IS NOT NULL
),
Ranked AS (
  SELECT
    Kontinent,
    Berg,
    Hoehe,
    RANK() OVER (PARTITION BY K_ID ORDER BY Hoehe DESC) AS rk
  FROM KontinentBerge
)
SELECT Kontinent, Berg, Hoehe
FROM Ranked
WHERE rk = 1
ORDER BY Hoehe DESC;`,
    hints: [
      'Vergessen Sie `b.Hoehe IS NOT NULL` nicht — sonst gewinnt in PostgreSQL bei `ORDER BY Hoehe DESC` ein Berg mit `NULL`-Höhe (`NULLS FIRST`)!',
      'Deduplizieren Sie `(K_ID, B_ID)` vor `RANK() OVER (PARTITION BY K_ID ORDER BY Hoehe DESC)` oder nutzen Sie eine korrelierte `MAX(Hoehe)`-Unterabfrage.',
    ],
    solutionExplanation:
      'Kombiniert 5-Wege-Join, `NULL`-Falle bei `ORDER BY DESC` und `RANK() OVER (PARTITION BY ...)`. Liefert die höchsten Gipfel aller 5 Kontinente (Mount Everest, Aconcagua, Kilimanscharo, Montblanc, Mount Kosciuszko / Puncak Jaya je nach Datensatz).',
  },
  {
    id: 'terra-custom-9-staatsform-kategorien',
    schemaId: 'terra',
    title: 'Länder nach Staatsform-Kategorien zählen',
    source: 'Klausurtraining',
    difficulty: 'Klausurniveau',
    topics: ['CASE WHEN', 'LIKE', 'GROUP BY', 'COUNT', 'Unterabfrage'],
    prompt:
      'Ordnen Sie jedes Land anhand seiner `Staatsform` einer Kategorie (`Typ`) zu: `\'Monarchie\'` (enthält `onarchie` oder `oenig`), `\'Republik\'` (enthält `epublik` oder `Rep.`), `\'abhaengig\'` (enthält `abhaengig`), alle übrigen Länder als `\'Sonstige\'`. Geben Sie zu jeder Kategorie die Anzahl der Länder (`Anzahl`) aus, absteigend sortiert nach `Anzahl` und bei Gleichstand alphabetisch nach `Typ`.',
    expectedColumns: ['Typ', 'Anzahl'],
    orderMatters: true,
    solutionSql: `SELECT t.Typ, COUNT(*) AS Anzahl
FROM (
  SELECT CASE
           WHEN Staatsform LIKE '%onarchie%' OR Staatsform LIKE '%oenig%' THEN 'Monarchie'
           WHEN Staatsform LIKE '%epublik%'  OR Staatsform LIKE '%Rep.%'  THEN 'Republik'
           WHEN Staatsform LIKE '%abhaengig%'                             THEN 'abhaengig'
           ELSE 'Sonstige'
         END AS Typ
  FROM Land
) t
GROUP BY t.Typ
ORDER BY Anzahl DESC, t.Typ ASC;`,
    alternativeSolutions: [
      `WITH Kategorien AS (
  SELECT CASE
           WHEN Staatsform LIKE '%onarchie%' OR Staatsform LIKE '%oenig%' THEN 'Monarchie'
           WHEN Staatsform LIKE '%epublik%'  OR Staatsform LIKE '%Rep.%'  THEN 'Republik'
           WHEN Staatsform LIKE '%abhaengig%'                             THEN 'abhaengig'
           ELSE 'Sonstige'
         END AS Typ
  FROM Land
)
SELECT Typ, COUNT(*) AS Anzahl
FROM Kategorien
GROUP BY Typ
ORDER BY Anzahl DESC, Typ ASC;`,
    ],
    hints: [
      'Achten Sie darauf, dass auch Länder mit fehlender Staatsform (`Staatsform IS NULL`) mitgezählt werden — über `ELSE \'Sonstige\'` landen sie automatisch in der Kategorie `\'Sonstige\'`.',
      'Papier-SQL-Fallen: (1) `CASE WHEN ... THEN ... ELSE ... END AS Typ`, (2) nach `OR` den Spaltennamen wiederholen (`Staatsform LIKE \'%onarchie%\' OR Staatsform LIKE \'%oenig%\'`), (3) Wildcards `%` auf beiden Seiten (`\'%epublik%\'`), (4) Unteranfrage in `FROM` für `GROUP BY`.',
    ],
    solutionExplanation:
      'Klassische Klausuraufgabe (wie Termin C Aufg. 2f): `CASE WHEN ... END AS Typ` wird in einer `FROM`-Unteranfrage berechnet, damit außen sauber nach `t.Typ` gruppiert werden kann.',
  },
  {
    id: 'terra-custom-10-berge-hoehenstufen-null',
    schemaId: 'terra',
    title: 'Berge nach Höhenstufen klassifizieren',
    source: 'Klausurtraining',
    difficulty: 'Mittel',
    topics: ['CASE WHEN', 'NULL-Semantik / 3VL', 'GROUP BY', 'COUNT', 'Unterabfrage'],
    prompt:
      'Ordnen Sie jeden Berg anhand seiner `Hoehe` einer Höhenstufe (`Stufe`) zu: unter 3000 m als `\'Mittelgebirge\'`, von 3000 m bis einschließlich 5999 m als `\'Hochgebirge\'`, ab 6000 m als `\'Sechstausender+\'` und Berge ohne bekannte Höhe als `\'Unbekannt\'`. Geben Sie zu jeder vorkommenden `Stufe` die Anzahl der Berge (`Anzahl`) aus, absteigend sortiert nach `Anzahl` und bei Gleichstand alphabetisch nach `Stufe`.',
    expectedColumns: ['Stufe', 'Anzahl'],
    orderMatters: true,
    solutionSql: `SELECT t.Stufe, COUNT(*) AS Anzahl
FROM (
  SELECT CASE
           WHEN Hoehe IS NULL THEN 'Unbekannt'
           WHEN Hoehe < 3000 THEN 'Mittelgebirge'
           WHEN Hoehe < 6000 THEN 'Hochgebirge'
           ELSE 'Sechstausender+'
         END AS Stufe
  FROM Berg
) t
GROUP BY t.Stufe
ORDER BY Anzahl DESC, t.Stufe ASC;`,
    alternativeSolutions: [
      `SELECT t.Stufe, COUNT(*) AS Anzahl
FROM (
  SELECT CASE
           WHEN Hoehe < 3000 THEN 'Mittelgebirge'
           WHEN Hoehe BETWEEN 3000 AND 5999 THEN 'Hochgebirge'
           WHEN Hoehe >= 6000 THEN 'Sechstausender+'
           ELSE 'Unbekannt'
         END AS Stufe
  FROM Berg
) t
GROUP BY t.Stufe
ORDER BY Anzahl DESC, t.Stufe ASC;`,
    ],
    hints: [
      'Bedingungen im `CASE WHEN`: `Hoehe IS NULL` → `\'Unbekannt\'`, `Hoehe < 3000` → `\'Mittelgebirge\'`, `Hoehe BETWEEN 3000 AND 5999` (bzw. `Hoehe < 6000`) → `\'Hochgebirge\'`, `Hoehe >= 6000` → `\'Sechstausender+\'`.',
      'Klausurfalle 3VL/`NULL`: Schreiben Sie niemals `Hoehe = NULL` (immer `Hoehe IS NULL`), und achten Sie darauf, dass `NULL` nicht versehentlich in einen `ELSE \'Sechstausender+\'`-Zweig rutscht (z. B. hat `Mandalaspitze` `Hoehe IS NULL`).',
      'Berechnen Sie `Stufe` in einer `FROM (...) t`-Unteranfrage (oder `WITH`-CTE) und gruppieren Sie außen nach `t.Stufe`.',
    ],
    solutionExplanation:
      'Prüft `Hoehe IS NULL` ausdrücklich vor den numerischen Schwellenwerten (bzw. fängt `NULL` gezielt im `ELSE`-Zweig auf) und gruppiert anschließend über die `FROM`-Unteranfrage.',
  },
  {
    id: 'terra-custom-11-range-framing-nachbarberge',
    schemaId: 'terra',
    title: 'Abweichung der Berge im ±500m-Höhenband',
    source: 'Klausurtraining',
    difficulty: 'Klausurniveau',
    topics: ['Window Function', 'PARTITION BY', 'RANGE BETWEEN', 'WINDOW-Klausel', 'NULL-Filter'],
    prompt:
      'Betrachten Sie alle Berge, deren `Gebirge` und `Hoehe` bekannt sind. Geben Sie für jeden dieser Berge `Gebirge`, `Name`, `Hoehe`, die Anzahl der Berge desselben Gebirges, deren Höhe um höchstens 500 m von der eigenen Höhe abweicht (`AnzahlImBand`), sowie die auf eine Nachkommastelle gerundete absolute Abweichung der eigenen Höhe vom Durchschnitt dieses Höhenbands (`Abweichung`) aus. Sortieren Sie aufsteigend nach `Gebirge`, `Hoehe` und `Name`.',
    expectedColumns: ['Gebirge', 'Name', 'Hoehe', 'AnzahlImBand', 'Abweichung'],
    orderMatters: true,
    solutionSql: `SELECT Gebirge,
       Name,
       Hoehe,
       COUNT(*) OVER w AS AnzahlImBand,
       ROUND(ABS(Hoehe - AVG(Hoehe) OVER w), 1) AS Abweichung
FROM Berg
WHERE Gebirge IS NOT NULL
  AND Hoehe IS NOT NULL
WINDOW w AS (
  PARTITION BY Gebirge
  ORDER BY Hoehe ASC
  RANGE BETWEEN 500 PRECEDING AND 500 FOLLOWING
)
ORDER BY Gebirge ASC, Hoehe ASC, Name ASC;`,
    alternativeSolutions: [
      `SELECT Gebirge,
       Name,
       Hoehe,
       COUNT(*) OVER (
         PARTITION BY Gebirge
         ORDER BY Hoehe ASC
         RANGE BETWEEN 500 PRECEDING AND 500 FOLLOWING
       ) AS AnzahlImBand,
       ROUND(ABS(Hoehe - AVG(Hoehe) OVER (
         PARTITION BY Gebirge
         ORDER BY Hoehe ASC
         RANGE BETWEEN 500 PRECEDING AND 500 FOLLOWING
       )), 1) AS Abweichung
FROM Berg
WHERE Gebirge IS NOT NULL
  AND Hoehe IS NOT NULL
ORDER BY Gebirge ASC, Hoehe ASC, Name ASC;`,
    ],
    hints: [
      'Filtern Sie zuerst auf Berge mit bekanntem Gebirge und bekannter Höhe: `WHERE Gebirge IS NOT NULL AND Hoehe IS NOT NULL`.',
      'Genau wie in Blatt 12 Aufg. 1(c) vereint diese Anfrage alle 3 Window-Konzepte: Partitionierung (`PARTITION BY Gebirge`), Sortierung (`ORDER BY Hoehe ASC`) und wertebasiertes Framing (`RANGE BETWEEN 500 PRECEDING AND 500 FOLLOWING` — nicht `ROWS`!).',
      'Die beiden Kennzahlen berechnen Sie mit `COUNT(*) OVER w` und `ROUND(ABS(Hoehe - AVG(Hoehe) OVER w), 1)` (wobei `w` über `WINDOW w AS (...)` definiert werden kann).',
    ],
    solutionExplanation:
      'Demonstriert den entscheidenden Unterschied zwischen `RANGE` (Werteintervall `[Hoehe - 500, Hoehe + 500]`) und `ROWS` (±500 Zeilen, was die gesamte Partition wäre) sowie die `WINDOW w AS (...)`-Wiederverwendung.',
  },
  {
    id: 'terra-custom-12-medaillen-top3-pro-kontinent',
    schemaId: 'terra',
    title: 'Top-3-Länder pro Kontinent mit Medaillen',
    source: 'Klausurtraining',
    difficulty: 'Klausurniveau',
    topics: ['Window Function', 'PARTITION BY', 'RANK() OVER', 'CASE WHEN', 'WITH / CTE'],
    prompt:
      'Bestimmen Sie für jeden Kontinent die drei bevölkerungsreichsten Länder (nach `Einwohner`). Berücksichtigen Sie dabei nur Länder mit bekannter Einwohnerzahl, die zu mindestens 50 % auf dem jeweiligen Kontinent liegen. Bei gleicher Einwohnerzahl erhalten Länder denselben Rang (mit Sprung nach Gleichständen). Ordnen Sie dem Rang eine `Medaille` zu: Rang 1 erhält `\'Gold\'`, Rang 2 `\'Silber\'` und Rang 3 `\'Bronze\'`. Geben Sie `Kontinent`, `Land`, `Einwohner`, `Rang` und `Medaille` aus, aufsteigend sortiert nach `Kontinent`, `Rang` und `Land`.',
    expectedColumns: ['Kontinent', 'Land', 'Einwohner', 'Rang', 'Medaille'],
    orderMatters: true,
    solutionSql: `WITH KontinentRang AS (
  SELECT k.Name AS Kontinent,
         l.Name AS Land,
         l.Einwohner,
         RANK() OVER (PARTITION BY k.K_ID ORDER BY l.Einwohner DESC) AS Rang
  FROM Kontinent k
  JOIN umfasst u ON u.K_ID = k.K_ID
  JOIN Land l ON l.L_ID = u.L_ID
  WHERE u.Prozent >= 50
    AND l.Einwohner IS NOT NULL
)
SELECT Kontinent,
       Land,
       Einwohner,
       Rang,
       CASE
         WHEN Rang = 1 THEN 'Gold'
         WHEN Rang = 2 THEN 'Silber'
         ELSE 'Bronze'
       END AS Medaille
FROM KontinentRang
WHERE Rang <= 3
ORDER BY Kontinent ASC, Rang ASC, Land ASC;`,
    alternativeSolutions: [
      `SELECT t.Kontinent,
       t.Land,
       t.Einwohner,
       t.Rang,
       CASE
         WHEN t.Rang = 1 THEN 'Gold'
         WHEN t.Rang = 2 THEN 'Silber'
         WHEN t.Rang = 3 THEN 'Bronze'
       END AS Medaille
FROM (
  SELECT k.Name AS Kontinent,
         l.Name AS Land,
         l.Einwohner,
         RANK() OVER (PARTITION BY k.K_ID ORDER BY l.Einwohner DESC) AS Rang
  FROM Kontinent k
  JOIN umfasst u ON u.K_ID = k.K_ID
  JOIN Land l ON l.L_ID = u.L_ID
  WHERE u.Prozent >= 50
    AND l.Einwohner IS NOT NULL
) t
WHERE t.Rang <= 3
ORDER BY t.Kontinent ASC, t.Rang ASC, t.Land ASC;`,
    ],
    hints: [
      'Achten Sie auf `u.Prozent >= 50` und `l.Einwohner IS NOT NULL` (sonst sortiert PostgreSQL `NULL`-Werte bei `ORDER BY DESC` nach oben).',
      'Window-Funktionen dürfen nicht direkt in `WHERE` stehen! Berechnen Sie `RANK() OVER (PARTITION BY k.K_ID ORDER BY l.Einwohner DESC)` zuerst in einer `WITH`-CTE (oder `FROM`-Unteranfrage) und filtern Sie außen auf `Rang <= 3` inkl. `CASE WHEN` für die Medaille (wie im Medaillengewinner-Beispiel aus VL 19).',
    ],
    solutionExplanation:
      'Verbindet Top-N-Filterung pro Partition mit `CASE WHEN` (exakt das Medaillengewinner-Muster aus VL 19) und schützt per `l.Einwohner IS NOT NULL` vor `NULLS FIRST` bei `ORDER BY DESC`.',
  },
];
