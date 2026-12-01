# `tickbit.mascot` format (version 1)

A mascot is a single JSON document. It is pure data: no code, no external references. The same file is used on disk (`<app-data>/mascots/<id>/mascot.json`) and for import/export.

```jsonc
{
  "format": "tickbit.mascot",        // required, constant
  "formatVersion": 1,               // required; readers reject versions newer than they support
  "id": "uuid",                     // required; regenerated on import/duplicate
  "name": "Mochi",
  "description": "…",
  "author": "…",
  "width": 32, "height": 32,        // 8–128 px
  "palette": ["#00000000", "#2b2233", "…"],   // ≤256 colors, #rgb/#rrggbb/#rrggbbaa; index 0 = transparent
  "layers": [                        // bottom → top, 1–16
    { "id": "body", "name": "Body", "visible": true, "opacity": 1 }
  ],
  "animations": [                    // 1–64
    {
      "id": "idle", "name": "Idle",
      "category": "action",          // free-form label ("expression", "action", …)
      "loop": true,                  // non-looping animations return to the idle mapping when done
      "speed": 1.0,                  // playback multiplier 0.1–8
      "frames": [                    // 1–128
        { "id": "idle-1", "duration": 500, "cels": { "body": "<rle1>", "face": "<rle1>" } }
      ]
    }
  ],
  "events": { "idle": "idle", "taskCompleted": "happy", "routineDue": "reminding" },
  "messages": { "click": ["Hehe!"] },  // optional voice lines per event
  "createdAt": "…", "updatedAt": "…",
  "extensions": {}                     // reserved for future additions (accessories, outfits, sounds…)
}
```

## Cels (`rle1`)

Each cel is the pixel data for one layer in one frame: `width × height` palette indices in row-major order, run-length encoded as comma-separated tokens `index` or `index*count`.

- `"0*60,1*4"` → 60 transparent pixels then 4 pixels of palette color 1.
- `""` (or a missing layer key) → fully transparent.

Readers must verify the decoded length equals `width × height` and every index is `< palette.length`.

## Events

Events are app moments. The app defines the keys; each mascot chooses which animation to play:

| Key | When | Fallback |
| --- | --- | --- |
| `idle` | Resting loop | first animation |
| `click` | User clicks the mascot | `taskCompleted` → `idle` |
| `reminder` | Generic nudge | `idle` |
| `routineDue` | Routine reminder time | `reminder` |
| `taskDue` | Task due soon | `reminder` |
| `eventUpcoming` | Event about to start | `reminder` |
| `taskCompleted` | Task completed | `idle` |
| `routineCompleted` | Routine completed | `taskCompleted` |
| `random` | Occasional visit | `idle` |

New event keys can be added in future versions without breaking older mascots: unmapped events walk the fallback chain.

## Versioning

- Additive changes (new optional fields, new event keys, `extensions` entries) keep `formatVersion: 1`.
- Breaking changes bump the version and add a migration step in both `src/features/mascots/engine/format.ts#migrateProject` and `src-tauri/src/features/mascots/format.rs#migrate`, so old exports keep importing.
- Unknown fields are preserved when saving.
