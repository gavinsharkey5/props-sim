import type { Sport } from "../types";

type T = [abbr: string, name: string, color: string, conf: string];

export const TEAM_DATA: Record<Sport, T[]> = {
  NBA: [
    ["ATL", "Atlanta Hawks", "#E03A3E", "East"], ["BOS", "Boston Celtics", "#007A33", "East"], ["BKN", "Brooklyn Nets", "#777777", "East"],
    ["CHA", "Charlotte Hornets", "#1D1160", "East"], ["CHI", "Chicago Bulls", "#CE1141", "East"], ["CLE", "Cleveland Cavaliers", "#860038", "East"],
    ["DAL", "Dallas Mavericks", "#00538C", "West"], ["DEN", "Denver Nuggets", "#0E2240", "West"], ["DET", "Detroit Pistons", "#C8102E", "East"],
    ["GSW", "Golden State Warriors", "#1D428A", "West"], ["HOU", "Houston Rockets", "#CE1141", "West"], ["IND", "Indiana Pacers", "#002D62", "East"],
    ["LAC", "LA Clippers", "#C8102E", "West"], ["LAL", "Los Angeles Lakers", "#552583", "West"], ["MEM", "Memphis Grizzlies", "#5D76A9", "West"],
    ["MIA", "Miami Heat", "#98002E", "East"], ["MIL", "Milwaukee Bucks", "#00471B", "East"], ["MIN", "Minnesota Timberwolves", "#0C2340", "West"],
    ["NOP", "New Orleans Pelicans", "#0C2340", "West"], ["NYK", "New York Knicks", "#006BB6", "East"], ["OKC", "Oklahoma City Thunder", "#007AC1", "West"],
    ["ORL", "Orlando Magic", "#0077C0", "East"], ["PHI", "Philadelphia 76ers", "#006BB6", "East"], ["PHX", "Phoenix Suns", "#1D1160", "West"],
    ["POR", "Portland Trail Blazers", "#E03A3E", "West"], ["SAC", "Sacramento Kings", "#5A2D81", "West"], ["SAS", "San Antonio Spurs", "#8A8D8F", "West"],
    ["TOR", "Toronto Raptors", "#CE1141", "East"], ["UTA", "Utah Jazz", "#002B5C", "West"], ["WAS", "Washington Wizards", "#002B5C", "East"],
  ],
  NFL: [
    ["ARI", "Arizona Cardinals", "#97233F", "NFC West"], ["ATL", "Atlanta Falcons", "#A71930", "NFC South"], ["BAL", "Baltimore Ravens", "#241773", "AFC North"],
    ["BUF", "Buffalo Bills", "#00338D", "AFC East"], ["CAR", "Carolina Panthers", "#0085CA", "NFC South"], ["CHI", "Chicago Bears", "#0B162A", "NFC North"],
    ["CIN", "Cincinnati Bengals", "#FB4F14", "AFC North"], ["CLE", "Cleveland Browns", "#311D00", "AFC North"], ["DAL", "Dallas Cowboys", "#003594", "NFC East"],
    ["DEN", "Denver Broncos", "#FB4F14", "AFC West"], ["DET", "Detroit Lions", "#0076B6", "NFC North"], ["GB", "Green Bay Packers", "#203731", "NFC North"],
    ["HOU", "Houston Texans", "#03202F", "AFC South"], ["IND", "Indianapolis Colts", "#002C5F", "AFC South"], ["JAX", "Jacksonville Jaguars", "#006778", "AFC South"],
    ["KC", "Kansas City Chiefs", "#E31837", "AFC West"], ["LV", "Las Vegas Raiders", "#A5ACAF", "AFC West"], ["LAC", "Los Angeles Chargers", "#0080C6", "AFC West"],
    ["LAR", "Los Angeles Rams", "#003594", "NFC West"], ["MIA", "Miami Dolphins", "#008E97", "AFC East"], ["MIN", "Minnesota Vikings", "#4F2683", "NFC North"],
    ["NE", "New England Patriots", "#002244", "AFC East"], ["NO", "New Orleans Saints", "#D3BC8D", "NFC South"], ["NYG", "New York Giants", "#0B2265", "NFC East"],
    ["NYJ", "New York Jets", "#125740", "AFC East"], ["PHI", "Philadelphia Eagles", "#004C54", "NFC East"], ["PIT", "Pittsburgh Steelers", "#FFB612", "AFC North"],
    ["SF", "San Francisco 49ers", "#AA0000", "NFC West"], ["SEA", "Seattle Seahawks", "#69BE28", "NFC West"], ["TB", "Tampa Bay Buccaneers", "#D50A0A", "NFC South"],
    ["TEN", "Tennessee Titans", "#4B92DB", "AFC South"], ["WAS", "Washington Commanders", "#5A1414", "NFC East"],
  ],
  CFB: [
    ["UGA", "Georgia Bulldogs", "#BA0C2F", "SEC"], ["BAMA", "Alabama Crimson Tide", "#9E1B32", "SEC"], ["TEX", "Texas Longhorns", "#BF5700", "SEC"],
    ["LSU", "LSU Tigers", "#461D7C", "SEC"], ["OU", "Oklahoma Sooners", "#841617", "SEC"], ["TENN", "Tennessee Volunteers", "#FF8200", "SEC"],
    ["OSU", "Ohio State Buckeyes", "#BB0000", "Big Ten"], ["MICH", "Michigan Wolverines", "#00274C", "Big Ten"], ["PSU", "Penn State Nittany Lions", "#041E42", "Big Ten"],
    ["ORE", "Oregon Ducks", "#154733", "Big Ten"], ["USC", "USC Trojans", "#990000", "Big Ten"], ["WASH", "Washington Huskies", "#4B2E83", "Big Ten"],
    ["ND", "Notre Dame Fighting Irish", "#0C2340", "Ind"], ["CLEM", "Clemson Tigers", "#F56600", "ACC"], ["FSU", "Florida State Seminoles", "#782F40", "ACC"],
    ["MIA", "Miami Hurricanes", "#F47321", "ACC"], ["UTAH", "Utah Utes", "#CC0000", "Big 12"], ["KSU", "Kansas State Wildcats", "#512888", "Big 12"],
    ["ASU", "Arizona State Sun Devils", "#8C1D40", "Big 12"], ["BYU", "BYU Cougars", "#002E5D", "Big 12"],
  ],
};

export const FIRST = ["Jalen", "Marcus", "Tyrese", "Darius", "Andre", "Malik", "Cam", "Jordan", "Trey", "Devin", "Isaiah", "Xavier", "Caleb", "Bryce", "Mason", "Elijah", "Jaylen", "Keon", "Dante", "Rashad", "Nico", "Luka", "Theo", "Omar", "Quinn", "Reggie", "Tariq", "Zion", "Brandon", "Kendall", "Micah", "Derrick", "Avery", "Colby", "Shane", "Tre", "Javon", "Kobe", "Lamar", "Drew"];
export const LAST = ["Holloway", "Bennett", "Carter", "Whitfield", "Okafor", "Sampson", "Reyes", "Mitchell", "Fontaine", "Brooks", "Delgado", "Harmon", "Pryor", "Wainwright", "Ellison", "Castillo", "Vaughn", "Booker", "Lindqvist", "Nakamura", "Ashby", "Thornton", "McCall", "Grayson", "Oduya", "Pierce", "Kingsley", "Ramsey", "Stroud", "Abernathy", "Whitaker", "Mendez", "Calloway", "Duvall", "Faulk", "Greer", "Hollis", "Ingram", "Jeter", "Kessler", "Lattimore", "Merritt", "Novak", "Osei", "Pruitt"];
