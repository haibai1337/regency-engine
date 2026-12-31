# Changelog

## 0.9-b3 · Final Beta

- Artwork update for Windows restores HD faces in Seaward and the palace icon on the strategic map. The original 0.9-b3 ZIP can use the small update without reimporting game data.

- Birthright 1.5 adds Mieres and troop charters across the straits. Its 214 provinces include Seaward. Legacy Classic and Enhanced retain the 206-province Anuire map.
- Twenty-four more reconstructed adventures join Ruidewash, Malentor’s Tower and Rose Palace. The voyage to Seaward has its own letter and objective. Expeditions support parties of up to four, local maps, saved progress and a single settlement on return.
- Characters can advance, transfer equipment, prepare personal spells and use shortcuts. Strategic changes cover NPC diplomacy, military planning, allied defence, troop movement, upkeep and reports.
- Council and Maintenance transitions, diplomatic responses, palace upgrades, Contest targets, ley-line previews, Investiture under siege and map feedback have been revised.
- Multiple armies can contribute to one tactical encounter, up to 30 units on each side. Automatic resolution remains available.
- The portable build uses a matching HD.pack and the same Electron 45.8.2 runtime. Council now features five painted halls with animated advisers.

Back up the full saves directory. Extract to a new folder, reimport BIRTHV10 and start a new campaign. Beta saves can be incompatible.

## 0.9-b2 · Beta 2

### Managing a realm

- Legacy now has a two-column strip of 14 actions, a seasonal ledger and contextual orders for provinces, holdings and armies. Search for targets, review prices and see the outcome before closing the window.
- Select an army on the Legacy map to inspect its units and see what a march to a neighbouring province would cost. Confirming the end of a season can lead to a Regency Point challenge. You can save and resume that decision.
- In Birthright 1.5, look for clearer Maintenance controls, updated order panels and improved labels in Status and Inventory.
- A qualified mage can sign a Source response when the ruler cannot cast. A manually loaded 1.5 game between foreign actions lets you choose when to continue realm turns.

### Turn processing

- NPC turns reuse validated journal entries, economic calculations and financial forecasts. The engine shares unchanged state between decisions and batches worker updates to reduce copying and time spent waiting for the interface.
- Seasonal checkpoints carry forward payroll receipts and outstanding obligations. Paid reservations keep their settlement status.

### Saving and resuming

- Manual and automatic saves use separate compressed slots. A successful replacement keeps one previous generation. When recovery succeeds, a message identifies the copy the game loaded.
- Legacy retains the current and previous seasons plus pending messages. Birthright 1.5 takes linked Court and Regency checkpoints at Council and validates subsequent events on load. Open commitments, balances and the random sequence carry forward.
- Full history and replay from the first turn are off by default. Ongoing campaigns can still grow.

Back up your saves and start a new campaign. Save compatibility between beta releases is not guaranteed. See the [Beta 2 release notes](RELEASE_NOTES.md).

## [0.9-b1 · Beta 1](https://github.com/haibai1337/regency-engine/releases/tag/0.9-b1)

Initial public beta.

- Combined the Anuire strategy campaign, optional tactical combat and three 3D adventures in one Windows application.
- Added a graphical BIRTHV10 importer, local installation checks and repair.
- Bundled HD presentation in a versioned pack for offline use.
- Separated engine source, player-supplied game data and presentation assets.
