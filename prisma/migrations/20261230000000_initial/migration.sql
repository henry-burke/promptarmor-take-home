-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('SUBMITTER', 'REVIEWER', 'ADMIN');

-- CreateEnum
CREATE TYPE "ProductLine" AS ENUM ('PERSONAL_LOAN', 'CREDIT_CARD', 'MORTGAGE');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('EMAIL', 'PAID_SOCIAL', 'AFFILIATE_LANDING_PAGE', 'DISPLAY_AD');

-- CreateEnum
CREATE TYPE "Status" AS ENUM ('PENDING', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "Action" AS ENUM ('SUBMITTED', 'STATUS_CHANGED', 'ASSIGNED', 'COMMENTED', 'VERSION_UPLOADED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'SUBMITTER',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "productLine" "ProductLine" NOT NULL,
    "channel" "Channel" NOT NULL,
    "status" "Status" NOT NULL DEFAULT 'PENDING',
    "launchDate" TIMESTAMPTZ NOT NULL,
    "submitterId" UUID NOT NULL,
    "assigneeId" UUID,
    "currentVersionId" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_versions" (
    "id" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "copyText" TEXT NOT NULL,
    "assetUrl" TEXT,
    "assetKey" TEXT,
    "targetUrl" TEXT,
    "rulesetId" TEXT NOT NULL,
    "precheckFlags" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comments" (
    "id" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "parentId" UUID,
    "body" TEXT NOT NULL,
    "startOffset" INTEGER,
    "endOffset" INTEGER,
    "quote" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" "Action" NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_requestId_key" ON "submissions"("requestId");

-- CreateIndex
CREATE INDEX "submissions_status_launchDate_idx" ON "submissions"("status", "launchDate");

-- CreateIndex
CREATE INDEX "submissions_submitterId_idx" ON "submissions"("submitterId");

-- CreateIndex
CREATE INDEX "submissions_assigneeId_idx" ON "submissions"("assigneeId");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_id_currentVersionId_key" ON "submissions"("id", "currentVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "submission_versions_submissionId_id_key" ON "submission_versions"("submissionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_versions_submissionId_versionNumber_key" ON "submission_versions"("submissionId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "comments_versionId_id_key" ON "comments"("versionId", "id");

-- CreateIndex
CREATE INDEX "audit_logs_submissionId_createdAt_idx" ON "audit_logs"("submissionId", "createdAt");

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_submitterId_fkey" FOREIGN KEY ("submitterId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_id_currentVersionId_fkey" FOREIGN KEY ("id", "currentVersionId") REFERENCES "submission_versions"("submissionId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "submission_versions" ADD CONSTRAINT "submission_versions_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_versions" ADD CONSTRAINT "submission_versions_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_submissionId_versionId_fkey" FOREIGN KEY ("submissionId", "versionId") REFERENCES "submission_versions"("submissionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_versionId_parentId_fkey" FOREIGN KEY ("versionId", "parentId") REFERENCES "comments"("versionId", "id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_submissionId_versionId_fkey" FOREIGN KEY ("submissionId", "versionId") REFERENCES "submission_versions"("submissionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE submission_versions ADD CHECK ("versionNumber" > 0),
  ADD CHECK (num_nonnulls("assetUrl", "assetKey") = 1),
  ADD CHECK (jsonb_typeof("precheckFlags") = 'array');

-- The application accesses these tables through a dedicated server role.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE submission_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public TO clearpath_app;
GRANT SELECT ON users TO clearpath_app;
GRANT SELECT, INSERT, UPDATE ON submissions TO clearpath_app;
REVOKE ALL ON submission_versions, comments, audit_logs FROM PUBLIC, clearpath_app;
GRANT SELECT, INSERT ON submission_versions, comments, audit_logs TO clearpath_app;
CREATE POLICY app_access ON users FOR SELECT TO clearpath_app USING (true);
CREATE POLICY app_access ON submissions TO clearpath_app USING (true);
CREATE POLICY app_access ON submission_versions TO clearpath_app USING (true);
CREATE POLICY app_access ON comments TO clearpath_app USING (true);
CREATE POLICY app_access ON audit_logs TO clearpath_app USING (true);
