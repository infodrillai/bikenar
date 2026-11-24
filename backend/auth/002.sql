SET XACT_ABORT ON;
BEGIN TRANSACTION;
DECLARE @lockResult int;
EXEC @lockResult = sys.sp_getapplock @Resource = N'bikenar-auth-schema', @LockMode = N'Exclusive', @LockOwner = N'Transaction';
IF @lockResult < 0 THROW 50001, 'Could not lock auth schema.', 1;

IF NOT EXISTS (SELECT 1 FROM dbo.AuthSchemaVersion WHERE Version = 2)
BEGIN
  ALTER TABLE dbo.AuthUsers ADD OutletScope nvarchar(max) NULL;
  INSERT dbo.AuthSchemaVersion VALUES (2);
END;
COMMIT;
