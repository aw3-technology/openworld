/** What to know about a place, matched by name. Kept to facts that are easy to check. */
const STORIES: [RegExp, string][] = [
  [/ferry building/i, 'Opened in 1898 to a design by A. Page Brown. Its 75 metre clock tower was modelled on the Giralda in Seville. Before the bridges, most people arrived in the city through here.'],
  [/transamerica pyramid/i, 'Finished in 1972 to a design by William Pereira. At 260 metres it was the city’s tallest building until Salesforce Tower.'],
  [/salesforce tower/i, 'Opened in 2018 and designed by Pelli Clarke Pelli. At 326 metres it’s the tallest building in the city. Its crown shows moving pictures every night.'],
  [/coit tower/i, 'Built in 1933 with money left by Lillie Hitchcock Coit, who loved the city’s firefighters. Murals of working life in California cover the walls inside.'],
  [/grace cathedral/i, 'Completed in 1964 where the Crocker mansions stood until the fire of 1906. Its great doors are copies of Ghiberti’s Gates of Paradise in Florence.'],
  [/saints peter and paul/i, 'The Italian church of North Beach, finished in 1924. Joe DiMaggio and Marilyn Monroe had photographs taken on its steps after marrying at City Hall in 1954.'],
  [/palace hotel/i, 'The first Palace opened in 1875 as one of the largest hotels in the world. It burned after the 1906 earthquake, and this one opened in 1909.'],
  [/old san francisco mint|^old mint/i, 'Opened in 1874. Its own staff fought to save it from the fire of 1906, along with the gold inside.'],
  [/sentinel building/i, 'A copper-clad flatiron, finished in 1907. Francis Ford Coppola’s film company has owned it since the 1970s.'],
  [/flood building/i, 'Finished in 1904, and one of the few big buildings downtown to survive the earthquake two years later.'],
  [/cable car powerhouse/i, 'The cables under the streets are driven from here, and they pull every cable car in the city. The first line ran in 1873.'],
  [/oracle park/i, 'Home of the Giants since 2000. Balls hit over the right field wall can land in the water of McCovey Cove.'],
  [/city lights/i, 'Opened in 1953 by Lawrence Ferlinghetti and Peter Martin. It published Allen Ginsberg’s Howl.'],
  [/museum of modern art/i, 'Founded in 1935 as the first museum on the West Coast devoted to modern art. The brick building by Mario Botta opened in 1995, and the white wing behind it in 2016.'],
  [/rincon annex/i, 'A post office from 1940. Anton Refregier’s murals of California history are still in the lobby.'],
  [/555 california/i, 'Finished in 1969 as the headquarters of Bank of America. Its bay windows echo the ones on the city’s houses.'],
  [/hyatt regency san francisco$/i, 'John Portman’s hotel opened in 1973, with a 17-storey atrium inside its sloping wall.'],
  [/old saint mary/i, 'Dedicated in 1854 as California’s first cathedral. The clock carries the words “Son, observe the time and fly from evil.”'],
];
export const storyOf = (name?: string): string => STORIES.find(([r]) => name && r.test(name))?.[1] ?? '';
