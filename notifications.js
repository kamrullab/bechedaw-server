import { c } from "./db.js";
import { ObjectId } from "mongodb";
export async function notify(uid, message, session) {
  if (!ObjectId.isValid(uid)) return;
  await c("users").updateOne(
    { _id: new ObjectId(uid) },
    {
      $push: {
        notifications: {
          $each: [{ message, createdAt: new Date() }],
          $position: 0,
          $slice: 25,
        },
      },
    },
    { session },
  );
}
