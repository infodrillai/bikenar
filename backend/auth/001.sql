SET XACT_ABORT ON;
BEGIN TRANSACTION;
DECLARE @lockResult int;
EXEC @lockResult = sys.sp_getapplock @Resource = N'bikenar-auth-schema', @LockMode = N'Exclusive', @LockOwner = N'Transaction';
IF @lockResult < 0 THROW 50001, 'Could not lock auth schema.', 1;

IF OBJECT_ID(N'dbo.AuthSchemaVersion', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.AuthSchemaVersion (Version int NOT NULL PRIMARY KEY);
  CREATE TABLE dbo.AuthUsers (
    Id int IDENTITY PRIMARY KEY,
    Username varchar(64) NOT NULL UNIQUE,
    PasswordHash varchar(160) NOT NULL,
    IsSuperAdmin bit NOT NULL DEFAULT 0,
    IsActive bit NOT NULL DEFAULT 1,
    MustChangePassword bit NOT NULL DEFAULT 1,
    CONSTRAINT CK_AuthUsers_AdminActive CHECK (IsSuperAdmin = 0 OR IsActive = 1)
  );
  CREATE UNIQUE INDEX UX_AuthUsers_SuperAdmin ON dbo.AuthUsers(IsSuperAdmin) WHERE IsSuperAdmin = 1;
  CREATE TABLE dbo.AuthGrants (
    UserId int NOT NULL REFERENCES dbo.AuthUsers(Id),
    ReportId varchar(64) NOT NULL,
    PRIMARY KEY (UserId, ReportId)
  );
  CREATE TABLE dbo.AuthSessions (
    TokenHash binary(32) NOT NULL PRIMARY KEY,
    UserId int NOT NULL REFERENCES dbo.AuthUsers(Id),
    ExpiresAt datetime2 NOT NULL
  );
  CREATE INDEX IX_AuthSessions_User ON dbo.AuthSessions(UserId);
  CREATE INDEX IX_AuthSessions_Expiry ON dbo.AuthSessions(ExpiresAt);
  INSERT dbo.AuthSchemaVersion VALUES (1);
END;
COMMIT;
