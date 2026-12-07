import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { USER_FIELD_COLLECTIONS, USER_TREE_COLLECTION } from "@/src/lib/account/user-data-map";

/**
 * The export and the account wipe both walk user-data-map.ts, so a name in the wrong
 * list shows up in one place and not the other. `chat_history` was in the
 * `userId`-field list while the chat page writes conversations to
 * users/{uid}/chat_history/{convId}: the export printed an empty `chat_history: []`
 * beside the real conversations inside the user tree, and the admin delete path
 * deleted a top-level document nothing writes.
 */

describe("what the export and the wipe both walk", () => {
  it("does not list a top-level chat_history", () => {
    expect(USER_FIELD_COLLECTIONS).not.toContain("chat_history");
    expect(USER_TREE_COLLECTION).toBe("users");
  });

  it("keeps the conversations reachable through the users/{uid} tree", () => {
    const chat = readFileSync("app/(dashboard)/chat/page.tsx", "utf8");
    expect(chat).toContain('collection(db, "users", user.uid, "chat_history")');
  });

  it("exports the user tree, so a user's own conversations come back in the export", () => {
    const route = readFileSync("app/api/account/export/route.ts", "utf8");
    expect(route).toContain("readUserTree(userId");
    expect(route).toContain("data[USER_TREE_COLLECTION]");
  });

  it("wipes the tree on an admin delete instead of the users document alone", () => {
    const route = readFileSync("app/api/admin/users/route.ts", "utf8");
    expect(route).toContain("deleteUserData(uid)");
    expect(route).not.toContain("collection('chat_history').doc(uid).delete()");
  });
});
