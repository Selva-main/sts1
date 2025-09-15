/**
 * Passport.js Configuration for STS1 Platform
 * OAuth and authentication strategies
 */

const passport = require('passport');
const JwtStrategy = require('passport-jwt').Strategy;
const ExtractJwt = require('passport-jwt').ExtractJwt;
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const config = require('./index');
const logger = require('../utils/logger');

// JWT Strategy
passport.use(new JwtStrategy({
  jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
  secretOrKey: config.jwt.secret,
  issuer: config.jwt.issuer,
  audience: config.jwt.audience,
}, async (payload, done) => {
  try {
    // TODO: Fetch user from database
    const user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
      organizationId: payload.organizationId
    };
    
    return done(null, user);
  } catch (error) {
    logger.error('JWT Strategy Error:', error);
    return done(error, false);
  }
}));

// Google OAuth Strategy
if (config.oauth.google.clientId) {
  passport.use(new GoogleStrategy({
    clientID: config.oauth.google.clientId,
    clientSecret: config.oauth.google.clientSecret,
    callbackURL: config.oauth.google.callbackUrl,
  }, async (accessToken, refreshToken, profile, done) => {
    try {
      // TODO: Handle Google OAuth user
      const user = {
        googleId: profile.id,
        email: profile.emails[0].value,
        firstName: profile.name.givenName,
        lastName: profile.name.familyName,
        profilePicture: profile.photos[0].value
      };
      
      logger.auth('google_oauth_success', null, null, null, { email: user.email });
      return done(null, user);
    } catch (error) {
      logger.error('Google OAuth Error:', error);
      return done(error, false);
    }
  }));
}

// Initialize passport
function initializePassport(app) {
  app.use(passport.initialize());
  app.use(passport.session());
  
  passport.serializeUser((user, done) => {
    done(null, user.id);
  });
  
  passport.deserializeUser(async (id, done) => {
    try {
      // TODO: Fetch user from database
      const user = { id };
      done(null, user);
    } catch (error) {
      done(error, null);
    }
  });
}

module.exports = { initializePassport };