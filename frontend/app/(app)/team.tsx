import PlaceholderScreen from "@/src/features/shared/placeholder/PlaceholderScreen";
import CrowdControlTeamScreen from "@/src/features/crowd_control/screens/TeamScreen";
import { useSelector } from "react-redux";
import { RootState } from "@/src/state/store";

// The '/team' route: Crowd Control's "See All Personnel" (their own team). Other roles
// that are allowed here have nothing built for this screen yet, so they get the
// placeholder like every other not-yet-built route.
export default function TeamRoute() {
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);
  if (selectedRole === "crowd_control") return <CrowdControlTeamScreen />;
  return <PlaceholderScreen />;
}