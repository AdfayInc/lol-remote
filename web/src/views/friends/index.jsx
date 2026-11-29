import { chat } from "../../state/social.js";
import { Chat } from "./Chat.jsx";
import { FriendList } from "./FriendList.jsx";

export function FriendsTab() {
  return chat.value ? <Chat /> : <FriendList />;
}
