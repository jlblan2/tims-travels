// Common kinds of places and their OpenStreetMap tags, offered in the topic editor so that a new
// topic can be made without knowing the tags. [label, key, value]; value "*" = any value.
// Anything not here can still be typed in as "Another tag" (see wiki.openstreetmap.org/wiki/Map_features).
(function (root) {
  'use strict';
  root.CATALOG = [
    ['Food and drink', [
      ['Restaurants', 'amenity', 'restaurant'], ['Cafés and coffee shops', 'amenity', 'cafe'],
      ['Fast food', 'amenity', 'fast_food'], ['Ice cream', 'amenity', 'ice_cream'],
      ['Bars', 'amenity', 'bar'], ['Pubs', 'amenity', 'pub'], ['Biergartens', 'amenity', 'biergarten'],
      ['Bakeries', 'shop', 'bakery'], ['Farm shops and stands', 'shop', 'farm'],
      ['Farmers markets', 'amenity', 'marketplace'], ['Wine shops', 'shop', 'wine'],
      ['Breweries', 'craft', 'brewery'], ['Wineries', 'craft', 'winery'],
      ['Distilleries', 'craft', 'distillery'], ['Cideries', 'craft', 'cider'],
    ]],
    ['History', [
      ['Battlefields', 'historic', 'battlefield'], ['Forts', 'historic', 'fort'],
      ['Castles', 'historic', 'castle'], ['Ruins', 'historic', 'ruins'],
      ['Historic manors and houses', 'historic', 'manor'], ['Historic buildings', 'historic', 'building'],
      ['Archaeological sites', 'historic', 'archaeological_site'], ['Historic mines', 'historic', 'mine'],
      ['Historic mills', 'historic', 'mill'], ['Shipwrecks', 'historic', 'wreck'],
      ['Historic ships', 'historic', 'ship'], ['Historic railway stations', 'historic', 'railway_station'],
      ['Monuments', 'historic', 'monument'], ['Memorials', 'historic', 'memorial'],
      ['Historical markers', 'historic', 'marker'], ['Heritage railways', 'railway', 'preserved'],
      ['Windmills', 'man_made', 'windmill'], ['Watermills', 'man_made', 'watermill'],
      ['Lighthouses', 'man_made', 'lighthouse'], ['Covered bridges', 'bridge', 'covered'],
      ['Cemeteries', 'landuse', 'cemetery'], ['Churches and places of worship', 'amenity', 'place_of_worship'],
    ]],
    ['Nature and outdoors', [
      ['Waterfalls', 'waterway', 'waterfall'], ['Caves', 'natural', 'cave_entrance'],
      ['Hot springs', 'natural', 'hot_spring'], ['Springs', 'natural', 'spring'],
      ['Mountain peaks', 'natural', 'peak'], ['Natural arches', 'natural', 'arch'],
      ['Beaches', 'natural', 'beach'], ['Scenic viewpoints', 'tourism', 'viewpoint'],
      ['Nature reserves', 'leisure', 'nature_reserve'], ['Parks', 'leisure', 'park'],
      ['Gardens', 'leisure', 'garden'], ['National parks', 'boundary', 'national_park'],
      ['Trailheads', 'highway', 'trailhead'], ['Picnic sites', 'tourism', 'picnic_site'],
      ['Dog parks', 'leisure', 'dog_park'], ['Marinas', 'leisure', 'marina'],
      ['Boat ramps', 'leisure', 'slipway'], ['Fishing spots', 'leisure', 'fishing'],
    ]],
    ['Culture and fun', [
      ['Museums', 'tourism', 'museum'], ['Art galleries', 'tourism', 'gallery'],
      ['Public art', 'tourism', 'artwork'], ['Theatres', 'amenity', 'theatre'],
      ['Cinemas', 'amenity', 'cinema'], ['Libraries', 'amenity', 'library'],
      ['Planetariums', 'amenity', 'planetarium'], ['Zoos', 'tourism', 'zoo'],
      ['Aquariums', 'tourism', 'aquarium'], ['Theme parks', 'tourism', 'theme_park'],
      ['Water parks', 'leisure', 'water_park'], ['Tourist attractions', 'tourism', 'attraction'],
      ['Stadiums', 'leisure', 'stadium'], ['Golf courses', 'leisure', 'golf_course'],
      ['Mini golf', 'leisure', 'miniature_golf'], ['Casinos', 'amenity', 'casino'],
      ['Playgrounds', 'leisure', 'playground'],
    ]],
    ['Shopping', [
      ['Antique shops', 'shop', 'antiques'], ['Bookstores', 'shop', 'books'],
      ['Gift and souvenir shops', 'shop', 'gift'], ['Craft and hobby shops', 'shop', 'craft'],
      ['Second-hand and thrift shops', 'shop', 'second_hand'], ['Outdoor and camping gear', 'shop', 'outdoor'],
      ['Bicycle shops', 'shop', 'bicycle'], ['Music shops', 'shop', 'music'],
    ]],
    ['Travel and services', [
      ['Hotels', 'tourism', 'hotel'], ['Motels', 'tourism', 'motel'],
      ['Bed and breakfasts, guest houses', 'tourism', 'guest_house'], ['Campgrounds', 'tourism', 'camp_site'],
      ['RV parks', 'tourism', 'caravan_site'], ['RV dump stations', 'amenity', 'sanitary_dump_station'],
      ['Gas stations', 'amenity', 'fuel'], ['EV charging', 'amenity', 'charging_station'],
      ['Rest areas', 'highway', 'rest_area'], ['Public toilets', 'amenity', 'toilets'],
      ['Pharmacies', 'amenity', 'pharmacy'], ['Hospitals', 'amenity', 'hospital'],
      ['Post offices', 'amenity', 'post_office'], ['Ferry terminals', 'amenity', 'ferry_terminal'],
      ['Airports', 'aeroway', 'aerodrome'],
    ]],
  ];
})(self);
