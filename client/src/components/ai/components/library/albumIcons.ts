// The icons an album can have (owner, 2026-11-30: "add 30-40 top icons to pick when making an album, so we know which
// album it is"). Picked in the Name your album card, shown on the album's card and next to its name. The key is what
// the server keeps (AiLibraryAlbum.icon); a key not in this list shows no icon.
import {
  Images, Heart, Star, Sparkles, Camera, Plane, Mountain, TreePalm, Tent, Globe, MapPin, Sun, Snowflake, Flower2, Leaf,
  House, Users, Baby, Dog, Cat, PawPrint, Cake, Gift, PartyPopper, Trophy, Dumbbell, Utensils, Coffee, Music, Film,
  Gamepad2, Palette, BookOpen, GraduationCap, School, Briefcase, FileText, Lightbulb, ShoppingBag, Smile,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const ALBUM_ICONS: Array<{ key: string; label: string; icon: LucideIcon }> = [
  { key: 'images', label: 'Photos', icon: Images },
  { key: 'heart', label: 'Love', icon: Heart },
  { key: 'star', label: 'Favourite', icon: Star },
  { key: 'sparkles', label: 'Special', icon: Sparkles },
  { key: 'camera', label: 'Camera', icon: Camera },
  { key: 'plane', label: 'Travel', icon: Plane },
  { key: 'mountain', label: 'Mountains', icon: Mountain },
  { key: 'beach', label: 'Beach', icon: TreePalm },
  { key: 'tent', label: 'Camping', icon: Tent },
  { key: 'globe', label: 'World', icon: Globe },
  { key: 'place', label: 'Place', icon: MapPin },
  { key: 'sun', label: 'Summer', icon: Sun },
  { key: 'snow', label: 'Winter', icon: Snowflake },
  { key: 'flower', label: 'Flowers', icon: Flower2 },
  { key: 'nature', label: 'Nature', icon: Leaf },
  { key: 'home', label: 'Home', icon: House },
  { key: 'family', label: 'Family', icon: Users },
  { key: 'baby', label: 'Baby', icon: Baby },
  { key: 'dog', label: 'Dog', icon: Dog },
  { key: 'cat', label: 'Cat', icon: Cat },
  { key: 'pets', label: 'Pets', icon: PawPrint },
  { key: 'birthday', label: 'Birthday', icon: Cake },
  { key: 'gift', label: 'Gifts', icon: Gift },
  { key: 'party', label: 'Party', icon: PartyPopper },
  { key: 'trophy', label: 'Wins', icon: Trophy },
  { key: 'fitness', label: 'Fitness', icon: Dumbbell },
  { key: 'food', label: 'Food', icon: Utensils },
  { key: 'coffee', label: 'Coffee', icon: Coffee },
  { key: 'music', label: 'Music', icon: Music },
  { key: 'film', label: 'Videos', icon: Film },
  { key: 'games', label: 'Games', icon: Gamepad2 },
  { key: 'art', label: 'Art', icon: Palette },
  { key: 'book', label: 'Books', icon: BookOpen },
  { key: 'study', label: 'Study', icon: GraduationCap },
  { key: 'school', label: 'School', icon: School },
  { key: 'work', label: 'Work', icon: Briefcase },
  { key: 'docs', label: 'Documents', icon: FileText },
  { key: 'ideas', label: 'Ideas', icon: Lightbulb },
  { key: 'shopping', label: 'Shopping', icon: ShoppingBag },
  { key: 'smile', label: 'Fun', icon: Smile },
];

const BY_KEY = new Map(ALBUM_ICONS.map((i) => [i.key, i.icon]));
/** The album's icon, or null when it has none */
export const albumIcon = (key?: string | null): LucideIcon | null => (key ? BY_KEY.get(key) ?? null : null);
