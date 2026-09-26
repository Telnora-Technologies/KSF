import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';

// This component defines the content for the '/status' route.
// C2c: used to unconditionally render the Unit Head screen set's status
// screen, now retired - falls back to a placeholder like every other
// route's "nothing built for this role/screen" case.
export default function StatusRoute() {
  return <PlaceholderScreen />;
}
