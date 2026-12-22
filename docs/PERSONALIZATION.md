# Personalization

**Signals:** worn outfits (+1, adjusted by a 1-5 rating when given), favorite outfits (+1.5), "Not for me" (-1), explicit selections (+1) and ratings (-1 to +1).
**Method:** each signal adds evidence to the items in the outfit and to their colors and styles. Affinity = signed evidence / (total evidence + 3), so one event nudges and many events commit. Evidence halves every 90 days.
**Use:** `outfit score = rules (compatibility, occasion, weather) blended 85% with 15% personal`, where personal = 60% taste + 40% repetition avoidance. Taste is exactly neutral (50) until something is learned.
**Repetition:** pieces worn inside your window (default 7 days, 0 turns it off) lose up to 30 points each (half for shoes, outer layers, accessories); re-creating a recent outfit loses 40 more.
**Control:** `/preferences` shows what was learned (only leanings backed by 2+ observations), turns learning off, sets the window, and deletes saved feedback. Nothing here trains a model or leaves your account.
