import { GraphQLError } from 'graphql';
import { combineResolvers, skip } from 'graphql-resolvers';
import { consumeAiRequest } from '../utils/aiUsageLimiter';

export const isAuthenticated = (parent, args, { me }) =>
  me ? skip : new GraphQLError('You are not authenticated as a user', {
    extensions: {
      code: 'UNAUTHENTICATED',
    },
  });

export const isAdmin = combineResolvers(
  isAuthenticated,
  (parent, args, { me: { role } }) =>
    role === 'ADMIN'
      ? skip
      : new GraphQLError('You are not authorized as an administrator', {
        extensions: {
          code: 'FORBIDDEN',
        },
      })
);

// Use after isAuthenticated on every AI resolver: one counted request per call.
export const aiRateLimited = (parent, args, { me }) => {
  const result = consumeAiRequest(me.id || me._id);
  if (result.allowed) return skip;
  const minutes = Math.max(1, Math.ceil(result.retryAfterMs / 60000));
  return new GraphQLError(
    `AI usage limit reached (${result.limit} per ${result.window}). Try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    {
      extensions: {
        code: 'AI_RATE_LIMITED',
        window: result.window,
        retryAfterMinutes: minutes,
      },
    }
  );
};
