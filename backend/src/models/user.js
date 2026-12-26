import { model } from './base.js';

export const User = model('users', 'user_id', [
  'full_name', 'email', 'password_hash', 'is_verified', 'role',
]);
