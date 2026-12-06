/* The area list: what the picker and the loader need before an area is loaded.
   Each area's own file (data/<id>.js) is the source of truth for its data, and is loaded only when it is selected. */
(window.WW_AREA_INDEX = window.WW_AREA_INDEX || []).push(
{ id: "berkeley", file: "data/berkeley.js", name: {"ar":"وسط بيركلي","en":"Downtown Berkeley"}, short: {"ar":"بيركلي","en":"Berkeley"}, place: {"ar":"كاليفورنيا، الولايات المتحدة","en":"California, USA"} },
{ id: "alexandria", file: "data/alexandria.js", name: {"ar":"وسط الإسكندرية","en":"Downtown Alexandria"}, short: {"ar":"الإسكندرية","en":"Alexandria"}, place: {"ar":"الإسكندرية، مصر","en":"Alexandria, Egypt"} },
{ id: "riyadh", file: "data/riyadh.js", name: {"ar":"العليا، الرياض","en":"Riyadh, Al Olaya"}, short: {"ar":"الرياض","en":"Riyadh"}, place: {"ar":"السعودية","en":"Saudi Arabia"} }
);
