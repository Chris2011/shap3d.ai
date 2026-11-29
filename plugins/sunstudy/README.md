# Sun study for Shap3D.ai

How much sun does the terrace get, where should the vegetable bed go, which roof face suits solar panels, how far does the new house shade the neighbours? The sun study shows the **shadows on the key days of the year** and the **hours of sun** every face gets on a day, as colours from blue (none) to red (all day).

![Sun study: a garden with a house, a shed and a tree-like block at the equinox – the hours of sun as colours, blue in the house's shadow to the north; the panel with the key days and the legend](docs/sunstudy.png)

## Use

1. Set where the model stands: _Model Info › Location_ (latitude, and where north is).
2. _Plugins › Sun study…_ › pick a key day – _Equinox_ (March), _Midsummer_ (June), _Midwinter_ (December) – or any month. The model's shadows switch on and show that day; the time comes from the _Shadows_ panel.
3. _Show hours of sun_: every visible face, split finely, gets the hours that day the sun shines on it – facing the sun and not in the shade of anything else – looked at every quarter of an hour. The legend runs from 0 h to the whole day's sun.
4. The colours go when the model or the day changes; the panel says so.

Times are solar time (12:00 = the sun at its highest), the day the middle of the month – as the app's shadows. There is no ground: a face only shades what lies behind it in the model.

## Scripts

```js
const { possible, most, points } = s3d.sunHours(6); // a day in June
```

See `docs/demo.js`.

## Build

```sh
npm run build   # dist/: plugin.js, README and package.json – install via Plugins › Load plugin folder… › dist
npm test        # the sun's place, day lengths, colours, splitting the faces
```
