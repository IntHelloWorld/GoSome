import { db } from "./lib/mongodb.mjs";

const tags = ["server-ce", "server-pro", "saas"];

const migrate = async () => {
  await db.users.updateMany(
    {
      $or: [
        { "ace.overallTheme": "" },
        { "ace.overallTheme": null },
        { "ace.overallTheme": { $exists: false } },
      ],
    },
    { $set: { "ace.overallTheme": "dark" } },
  );

  await db.users.updateMany(
    { "ace.overallTheme": "light-" },
    { $set: { "ace.overallTheme": "light" } },
  );

  await db.users.updateMany(
    {},
    {
      $unset: {
        "ace.theme": true,
        "ace.lightTheme": true,
        "ace.darkTheme": true,
      },
    },
  );
};

const rollback = async () => {
  await db.users.updateMany(
    { "ace.overallTheme": "dark" },
    { $set: { "ace.overallTheme": "" } },
  );

  await db.users.updateMany(
    { "ace.overallTheme": "light" },
    { $set: { "ace.overallTheme": "light-" } },
  );

  await db.users.updateMany(
    {},
    {
      $set: {
        "ace.theme": "textmate",
        "ace.lightTheme": "textmate",
        "ace.darkTheme": "overleaf_dark",
      },
    },
  );
};

export default {
  tags,
  migrate,
  rollback,
};
