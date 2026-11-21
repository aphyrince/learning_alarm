# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

    ```bash
    npm install
    ```

2. Start the app

    ```bash
    npx expo start
    ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## User API

Set `EXPO_PUBLIC_API_URL` to the Fastify server's base URL (without a trailing
API path), for example in `.env.development.local`. Use HTTPS for production;
HTTP is allowed only in development. The URL is included in the app bundle, so
do not put secrets in it. Configure the production value in the build/update
environment as well.

The user API exports `signup(name, password, email?)`, `login(name, password)`,
`getUser()`, and `logout()`. Signup creates an account but does not log in.
Login saves the token, user ID, and expiry using Expo SecureStore on native
devices. On web the session is kept only in memory and is lost on reload.
User dates are returned as `Date` objects. API failures throw `ApiError` with
the HTTP `status`; network and storage errors are also propagated. Logout keeps
the local session on network/server failure so it can be retried, and clears it
when the server confirms logout or rejects the token with 401.

The Fastify server is currently restricted to local development; see its README
for deployment and device access limitations. These API functions are not yet
connected to the login screens.

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **example** directory and create a blank **src/app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
