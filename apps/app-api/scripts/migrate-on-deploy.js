// 운영 배포를 빌드할 때 새 코드가 쓰는 테이블을 먼저 만든다. 실패하면 빌드가 실패해 이전 배포가 유지된다.
// 미리보기 배포는 운영 DB를 함께 쓸 수 있으므로 스키마를 바꾸지 않는다.
if (process.env.VERCEL_ENV === 'production') {
    await import('../dist/db/migrate.js');
    console.log('Database migrations are up to date.');
} else {
    console.log('Skipping database migrations outside production deployments.');
}
