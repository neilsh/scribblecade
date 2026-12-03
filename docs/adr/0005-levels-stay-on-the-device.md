# Levels stay on the device; no accounts, uploads, or sharing yet

Kids' photos never leave the device. Levels are saved in IndexedDB with file
export and import as the only way to move them. There are no accounts,
uploads, or analytics.

Sharing by link was measured (a compressed 512-cell map fits in a few
thousand URL characters, but the photo does not) and deferred. If it returns,
share the map and entities in the URL fragment and keep the photo local.
