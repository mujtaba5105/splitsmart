import { prisma } from "../db";
import { HttpError } from "./errors";

/** Throws 404 unless the user belongs to the group (404, not 403, so group ids can't be probed). */
export async function requireMember(groupId: string, userId: string) {
  const membership = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
  if (!membership) throw new HttpError(404, "Group not found");
}
