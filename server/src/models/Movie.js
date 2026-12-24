import mongoose from 'mongoose';

const episodeSchema = new mongoose.Schema(
  {
    episodeNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: [200, 'Episode title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Episode description cannot exceed 2000 characters'],
    },
    duration: {
      type: String,
      trim: true,
      default: '',
      maxlength: [40, 'Episode duration cannot exceed 40 characters'],
    },
    thumbnailUrl: {
      type: String,
      default: null,
    },
    videoUrl: {
      type: String,
      default: null,
    },
    videoQualities: {
      '480p': { type: String, default: null },
      '720p': { type: String, default: null },
      '1080p': { type: String, default: null },
    },
    storageProvider: {
      type: String,
      enum: ['r2', 'b2'],
      default: undefined,
    },
    fieldProviders: {
      type: Map,
      of: { type: String, enum: ['r2', 'b2', 'local'] },
      default: undefined,
    },
  },
  { _id: false }
);

const seasonSchema = new mongoose.Schema(
  {
    seasonNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    title: {
      type: String,
      trim: true,
      default: '',
      maxlength: [120, 'Season title cannot exceed 120 characters'],
    },
    episodes: {
      type: [episodeSchema],
      default: [],
    },
  },
  { _id: false }
);

const movieSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Movie title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      required: [true, 'Movie description is required'],
      trim: true,
      maxlength: [2500, 'Description cannot exceed 2500 characters'],
    },
    genres: {
      type: [String],
      required: [true, 'At least one genre is required'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one genre is required',
      },
    },
    releaseYear: {
      type: Number,
      required: [true, 'Release year is required'],
      min: [1888, 'Release year must be 1888 or later'],
      max: [2100, 'Release year cannot exceed 2100'],
    },
    duration: {
      type: String,
      required: [
        function () {
          return (this.type || this.categoryType || 'movie') !== 'series';
        },
        'Duration is required',
      ],
      default: 'Series',
      trim: true,
      maxlength: [40, 'Duration cannot exceed 40 characters'],
    },
    posterPath: {
      type: String,
      required: [true, 'Poster image path is required'],
    },
    backdropUrl: {
      type: String,
      default: null,
    },
    videoQualities: {
      '480p': { type: String, default: null },
      '720p': { type: String, default: null },
      '1080p': { type: String, default: null },
    },
    storageProvider: {
      type: String,
      enum: ['r2', 'b2'],
      default: 'r2',
    },
    fieldProviders: {
      type: Map,
      of: { type: String, enum: ['r2', 'b2', 'local'] },
      default: undefined,
    },
    featured: {
      type: Boolean,
      default: false,
    },
    type: {
      type: String,
      enum: ['movie', 'series'],
      default: 'movie',
    },
    categoryType: {
      type: String,
      enum: ['movie', 'series'],
      default: 'movie',
    },
    seasons: {
      type: [seasonSchema],
      default: undefined,
    },
    languages: {
      type: [String],
      default: ['Hindi', 'English', 'Tamil', 'Telugu'],
    },
    maturityRating: {
      type: String,
      default: 'U/A 16+',
      trim: true,
      maxlength: [24, 'Maturity rating cannot exceed 24 characters'],
    },
    views: {
      type: Number,
      default: 0,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

movieSchema.index({ title: 'text', description: 'text', genres: 'text' });

// Explicitly store documents in the 'Movies' collection
const Movie = mongoose.model('Movie', movieSchema, 'Movies');

export default Movie;
