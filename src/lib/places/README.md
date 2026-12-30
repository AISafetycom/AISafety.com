# Places

`places.tsv.gz` is the list behind the city box on /communities: about 237,000
names for every place in the world with more than 500 people.

City data from [GeoNames](https://www.geonames.org/), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: cut down to
name, country, and position, with a few common other names added.

To rebuild it, download and unzip
[cities500.zip](https://download.geonames.org/export/dump/cities500.zip), then:

    node scripts/build-places.mjs <path to cities500.txt>
