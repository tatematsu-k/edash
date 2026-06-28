CREATE TABLE "goals" (
	"id" serial PRIMARY KEY NOT NULL,
	"scope" text NOT NULL,
	"team_id" integer,
	"member_id" integer,
	"repo_id" integer,
	"metric_key" text NOT NULL,
	"direction" text NOT NULL,
	"target_value" double precision,
	"unit" text NOT NULL,
	"baseline_value" double precision,
	"baseline_captured_at" timestamp with time zone,
	"period_type" text DEFAULT 'quarter' NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"guardrail_metric_key" text,
	"status" text DEFAULT 'active' NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_repositories" (
	"team_id" integer NOT NULL,
	"repo_id" integer NOT NULL,
	CONSTRAINT "team_repositories_team_id_repo_id_pk" PRIMARY KEY("team_id","repo_id")
);
--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "role" text DEFAULT 'member' NOT NULL;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_repo_id_repositories_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repositories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_repositories" ADD CONSTRAINT "team_repositories_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_repositories" ADD CONSTRAINT "team_repositories_repo_id_repositories_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repositories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "goals_scope_idx" ON "goals" USING btree ("scope");--> statement-breakpoint
CREATE INDEX "goals_team_idx" ON "goals" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "goals_member_idx" ON "goals" USING btree ("member_id");--> statement-breakpoint
CREATE INDEX "team_repositories_repo_idx" ON "team_repositories" USING btree ("repo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "members_email_idx" ON "members" USING btree ("email");