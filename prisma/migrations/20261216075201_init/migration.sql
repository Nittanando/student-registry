-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('STAFF', 'STUDENT');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('PENDING', 'ACTIVE', 'REJECTED');

-- CreateEnum
CREATE TYPE "EnrolmentStatus" AS ENUM ('ENROLLED', 'DEFERRED', 'WITHDRAWN', 'COMPLETED');

-- CreateEnum
CREATE TYPE "GradeClassification" AS ENUM ('DISTINCTION', 'MERIT', 'PASS', 'FAIL');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "account_status" "AccountStatus" NOT NULL DEFAULT 'PENDING',
    "rejection_reason" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "programmes" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tuition_fee" DECIMAL(10,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "programmes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "students" (
    "id" TEXT NOT NULL,
    "student_id" TEXT,
    "user_id" TEXT NOT NULL,
    "programme_id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "academic_year" INTEGER NOT NULL,
    "enrolment_status" "EnrolmentStatus" NOT NULL DEFAULT 'ENROLLED',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_id_counters" (
    "id" TEXT NOT NULL,
    "academic_year" INTEGER NOT NULL,
    "last_sequence" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "student_id_counters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fee_accounts" (
    "id" TEXT NOT NULL,
    "student_ref_id" TEXT NOT NULL,
    "total_amount" DECIMAL(10,2) NOT NULL,
    "due_date" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "fee_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL,
    "fee_account_id" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "payment_date" DATE NOT NULL,
    "reference_number" TEXT NOT NULL,
    "void_reason" TEXT,
    "voided_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessments" (
    "id" TEXT NOT NULL,
    "programme_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" TEXT NOT NULL,
    "student_ref_id" TEXT NOT NULL,
    "assessment_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "stored_path" TEXT NOT NULL,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_late" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grades" (
    "id" TEXT NOT NULL,
    "student_ref_id" TEXT NOT NULL,
    "assessment_id" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "classification" "GradeClassification" NOT NULL,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "withhold_reason" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" TEXT,

    CONSTRAINT "grades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limits" (
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "window_start" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rate_limits_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_account_status_is_active_idx" ON "users"("role", "account_status", "is_active");

-- CreateIndex
CREATE INDEX "users_account_status_idx" ON "users"("account_status");

-- CreateIndex
CREATE INDEX "users_is_active_idx" ON "users"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "programmes_code_key" ON "programmes"("code");

-- CreateIndex
CREATE INDEX "programmes_is_active_idx" ON "programmes"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "students_student_id_key" ON "students"("student_id");

-- CreateIndex
CREATE UNIQUE INDEX "students_user_id_key" ON "students"("user_id");

-- CreateIndex
CREATE INDEX "students_user_id_idx" ON "students"("user_id");

-- CreateIndex
CREATE INDEX "students_programme_id_idx" ON "students"("programme_id");

-- CreateIndex
CREATE INDEX "students_enrolment_status_idx" ON "students"("enrolment_status");

-- CreateIndex
CREATE INDEX "students_is_active_idx" ON "students"("is_active");

-- CreateIndex
CREATE INDEX "students_programme_id_enrolment_status_is_active_idx" ON "students"("programme_id", "enrolment_status", "is_active");

-- CreateIndex
CREATE INDEX "students_academic_year_is_active_idx" ON "students"("academic_year", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "student_id_counters_academic_year_key" ON "student_id_counters"("academic_year");

-- CreateIndex
CREATE UNIQUE INDEX "fee_accounts_student_ref_id_key" ON "fee_accounts"("student_ref_id");

-- CreateIndex
CREATE INDEX "fee_accounts_student_ref_id_idx" ON "fee_accounts"("student_ref_id");

-- CreateIndex
CREATE INDEX "fee_accounts_due_date_idx" ON "fee_accounts"("due_date");

-- CreateIndex
CREATE INDEX "fee_accounts_is_active_idx" ON "fee_accounts"("is_active");

-- CreateIndex
CREATE INDEX "fee_accounts_due_date_is_active_idx" ON "fee_accounts"("due_date", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "payments_reference_number_key" ON "payments"("reference_number");

-- CreateIndex
CREATE INDEX "payments_fee_account_id_idx" ON "payments"("fee_account_id");

-- CreateIndex
CREATE INDEX "payments_fee_account_id_is_active_idx" ON "payments"("fee_account_id", "is_active");

-- CreateIndex
CREATE INDEX "payments_payment_date_idx" ON "payments"("payment_date");

-- CreateIndex
CREATE INDEX "assessments_programme_id_idx" ON "assessments"("programme_id");

-- CreateIndex
CREATE INDEX "assessments_deadline_idx" ON "assessments"("deadline");

-- CreateIndex
CREATE INDEX "assessments_is_active_idx" ON "assessments"("is_active");

-- CreateIndex
CREATE INDEX "assessments_programme_id_deadline_is_active_idx" ON "assessments"("programme_id", "deadline", "is_active");

-- CreateIndex
CREATE INDEX "submissions_student_ref_id_idx" ON "submissions"("student_ref_id");

-- CreateIndex
CREATE INDEX "submissions_assessment_id_idx" ON "submissions"("assessment_id");

-- CreateIndex
CREATE INDEX "submissions_is_late_idx" ON "submissions"("is_late");

-- CreateIndex
CREATE INDEX "submissions_is_active_idx" ON "submissions"("is_active");

-- CreateIndex
CREATE INDEX "submissions_assessment_id_is_late_is_active_idx" ON "submissions"("assessment_id", "is_late", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_student_ref_id_assessment_id_key" ON "submissions"("student_ref_id", "assessment_id");

-- CreateIndex
CREATE INDEX "grades_student_ref_id_idx" ON "grades"("student_ref_id");

-- CreateIndex
CREATE INDEX "grades_assessment_id_idx" ON "grades"("assessment_id");

-- CreateIndex
CREATE INDEX "grades_is_published_idx" ON "grades"("is_published");

-- CreateIndex
CREATE INDEX "grades_is_active_idx" ON "grades"("is_active");

-- CreateIndex
CREATE INDEX "grades_assessment_id_is_published_classification_is_active_idx" ON "grades"("assessment_id", "is_published", "classification", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "grades_student_ref_id_assessment_id_key" ON "grades"("student_ref_id", "assessment_id");

-- CreateIndex
CREATE INDEX "rate_limits_window_start_idx" ON "rate_limits"("window_start");

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "students" ADD CONSTRAINT "students_programme_id_fkey" FOREIGN KEY ("programme_id") REFERENCES "programmes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fee_accounts" ADD CONSTRAINT "fee_accounts_student_ref_id_fkey" FOREIGN KEY ("student_ref_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_fee_account_id_fkey" FOREIGN KEY ("fee_account_id") REFERENCES "fee_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_programme_id_fkey" FOREIGN KEY ("programme_id") REFERENCES "programmes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_student_ref_id_fkey" FOREIGN KEY ("student_ref_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grades" ADD CONSTRAINT "grades_student_ref_id_fkey" FOREIGN KEY ("student_ref_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grades" ADD CONSTRAINT "grades_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written constraints Prisma cannot express
ALTER TABLE "grades" ADD CONSTRAINT "grades_score_range_check" CHECK ("score" >= 0 AND "score" <= 100);
ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive_check" CHECK ("amount" > 0);
ALTER TABLE "rate_limits" ADD CONSTRAINT "rate_limits_attempts_nonneg_check" CHECK ("attempts" >= 0);
